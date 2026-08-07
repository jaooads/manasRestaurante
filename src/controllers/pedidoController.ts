import { Request, Response } from "express";
import { Pedido } from "../models/pedido.js";
import { ItemPedido } from "../models/itemPedido.js";
import { Cliente } from "../models/cliente.js";
import { Caixa } from "../models/caixa.js";
import { Produto } from "../models/produto.js";
import { PagamentoPedido } from "../models/pagamentoPedido.js";
import { sequelize } from "../database/database.js";
import { Transaction } from "sequelize";

const formasPagamento = ["dinheiro", "pix", "cartao", "nota"] as const;
const emCentavos = (valor: unknown) => Math.round(Number(valor) * 100);

type AlocacaoItem = { itemId: number; valor: number };

function lerItensPagamento(pagamento: PagamentoPedido): Array<number | AlocacaoItem> {
    if (!pagamento.itens) return [];
    try {
        const itens = JSON.parse(pagamento.itens);
        return Array.isArray(itens) ? itens : [];
    } catch {
        return [];
    }
}

export function calcularValoresPagosPorItem(pagamentos: PagamentoPedido[], itens: ItemPedido[]) {
    const totais = new Map(itens.map(item => [item.id, emCentavos(item.precoUnitario * item.quantidade)]));
    const pagos = new Map<number, number>();

    [...pagamentos].sort((a, b) => a.id - b.id).forEach(pagamento => {
        const registros = lerItensPagamento(pagamento);
        if (!registros.length) return;

        if (typeof registros[0] === "object") {
            registros.forEach(registro => {
                if (typeof registro !== "object" || registro === null) return;
                const itemId = Number(registro.itemId);
                const totalItem = totais.get(itemId);
                if (totalItem === undefined) return;
                const jaPago = pagos.get(itemId) || 0;
                const atribuido = Math.min(emCentavos(registro.valor), Math.max(0, totalItem - jaPago));
                pagos.set(itemId, jaPago + Math.max(0, atribuido));
            });
            return;
        }

        // Compatibilidade com pagamentos criados pela versão anterior, que guardava apenas os IDs.
        const ids = [...new Set(registros.map(Number).filter(Number.isInteger))];
        let restantePagamento = emCentavos(pagamento.valor);
        ids.forEach((itemId, indice) => {
            const totalItem = totais.get(itemId);
            if (totalItem === undefined || restantePagamento <= 0) return;
            const jaPago = pagos.get(itemId) || 0;
            const saldoItem = Math.max(0, totalItem - jaPago);
            const outrosSaldos = ids.slice(indice).reduce((soma, id) => {
                const total = totais.get(id) || 0;
                return soma + Math.max(0, total - (pagos.get(id) || 0));
            }, 0);
            const parcela = indice === ids.length - 1
                ? restantePagamento
                : Math.round(restantePagamento * (saldoItem / Math.max(1, outrosSaldos)));
            const atribuido = Math.min(saldoItem, parcela);
            pagos.set(itemId, jaPago + atribuido);
            restantePagamento -= atribuido;
        });
    });

    return pagos;
}

export function criarAlocacoes(
    dados: unknown,
    valorPagamento: number,
    itensPedido: ItemPedido[],
    pagamentos: PagamentoPedido[]
): { alocacoes: AlocacaoItem[]; erro?: string } {
    if (!Array.isArray(dados) || dados.length === 0) return { alocacoes: [] };

    const itensPorId = new Map(itensPedido.map(item => [item.id, item]));
    const pagosPorItem = calcularValoresPagosPorItem(pagamentos, itensPedido);
    const agrupadas = new Map<number, number>();

    if (dados.every(item => typeof item === "number" || typeof item === "string")) {
        const ids = [...new Set(dados.map(Number))];
        if (ids.some(id => !Number.isInteger(id) || !itensPorId.has(id))) {
            return { alocacoes: [], erro: "Um dos produtos selecionados não pertence a este pedido" };
        }
        const saldos = ids.map(itemId => {
            const item = itensPorId.get(itemId)!;
            return {
                itemId,
                saldo: Math.max(0, emCentavos(item.precoUnitario * item.quantidade) - (pagosPorItem.get(itemId) || 0))
            };
        });
        const saldoSelecionado = saldos.reduce((soma, item) => soma + item.saldo, 0);
        if (valorPagamento > saldoSelecionado) {
            return { alocacoes: [], erro: "O valor informado ultrapassa o saldo dos produtos selecionados" };
        }
        let restante = valorPagamento;
        saldos.forEach((item, indice) => {
            const valor = indice === saldos.length - 1
                ? restante
                : Math.min(item.saldo, Math.round(valorPagamento * item.saldo / Math.max(1, saldoSelecionado)));
            agrupadas.set(item.itemId, valor);
            restante -= valor;
        });
    } else {
        for (const dado of dados) {
            if (!dado || typeof dado !== "object") {
                return { alocacoes: [], erro: "Dados dos produtos selecionados são inválidos" };
            }
            const itemId = Number((dado as any).itemId);
            const valor = emCentavos((dado as any).valor);
            if (!Number.isInteger(itemId) || !itensPorId.has(itemId) || valor <= 0) {
                return { alocacoes: [], erro: "Dados dos produtos selecionados são inválidos" };
            }
            agrupadas.set(itemId, (agrupadas.get(itemId) || 0) + valor);
        }
    }

    const totalAlocado = [...agrupadas.values()].reduce((soma, valor) => soma + valor, 0);
    if (totalAlocado !== valorPagamento) {
        return { alocacoes: [], erro: "O valor recebido deve ser igual ao valor atribuído aos produtos" };
    }

    for (const [itemId, valor] of agrupadas) {
        const item = itensPorId.get(itemId)!;
        const totalItem = emCentavos(item.precoUnitario * item.quantidade);
        const saldoItem = totalItem - (pagosPorItem.get(itemId) || 0);
        if (valor > saldoItem) {
            return { alocacoes: [], erro: `${item.descricao} possui apenas R$ ${(saldoItem / 100).toFixed(2)} em aberto` };
        }
    }

    return {
        alocacoes: [...agrupadas].map(([itemId, valor]) => ({ itemId, valor: valor / 100 }))
    };
}

export const criarPedido = async (req: Request, res: Response) => {
    try {
        const caixaAberto = await Caixa.findOne({ where: { status: "aberto" } });
        if (!caixaAberto) {
            return res.status(400).json({ msg: "Não é possível criar pedido. Abra o caixa primeiro." });
        }

        const { clienteNome, itens } = req.body;
        if (!clienteNome || !itens || itens.length === 0) {
            return res.status(400).json({ msg: "Cliente e itens são obrigatórios" });
        }

        // Criar ou buscar cliente
        let cliente = await Cliente.findOne({ where: { nome: clienteNome } });
        if (!cliente) cliente = await Cliente.create({ nome: clienteNome });

        // Calcular total
        const total = itens.reduce((acc: number, item: any) => acc + item.quantidade * item.precoUnitario, 0);

        // Criar pedido
        const pedido = await Pedido.create({
            clienteId: cliente.id,
            caixaId: caixaAberto.id,
            total,
            status: "em_preparo"
        });

        // Criar itens
        const itensCriados = await Promise.all(
            itens.map(async (item: any) => {
                let produtoId = item.produtoId;
                if (!produtoId) {
                    const produto = await Produto.findOne({ where: { nome: item.descricao } });
                    if (!produto) throw new Error(`Produto não encontrado: ${item.descricao}`);
                    produtoId = produto.id;
                }
                return ItemPedido.create({
                    pedidoId: pedido.id,
                    descricao: item.descricao,
                    quantidade: item.quantidade,
                    precoUnitario: item.precoUnitario,
                    produtoId,
                });
            })
        );

        const pedidoCompleto = await Pedido.findOne({
            where: { id: pedido.id },
            include: [
                { model: Cliente, attributes: ["nome"] },
                { model: ItemPedido, as: "itens" },
                { model: PagamentoPedido, as: "pagamentos" },
            ],
        });

        return res.status(201).json({ msg: "Pedido criado com sucesso", pedido: pedidoCompleto });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao criar pedido", error });
    }
};

export const listarPedidos = async (_req: Request, res: Response) => {
    try {
        const pedidos = await Pedido.findAll({
            include: [
                { model: Cliente, attributes: ["nome"] },
                { model: ItemPedido, as: "itens" },
                { model: PagamentoPedido, as: "pagamentos" },
            ],
            order: [["data", "DESC"]],
        });
        return res.json(pedidos);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao listar pedidos", error });
    }
};

export const atualizarStatusPedido = async (req: Request, res: Response) => {
    try {
        const { pedidoId } = req.params;
        const { status } = req.body;

        if (status === "pago") {
            return res.status(400).json({ msg: "Finalize o pedido registrando o pagamento" });
        }
        if (!["em_preparo", "concluido"].includes(status)) {
            return res.status(400).json({ msg: "Status inválido" });
        }

        const pedido = await Pedido.findByPk(pedidoId);
        if (!pedido) return res.status(404).json({ msg: "Pedido não encontrado" });

        pedido.status = status as "em_preparo" | "concluido";
        await pedido.save();

        return res.json({ msg: "Status atualizado com sucesso", pedido });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao atualizar status", error });
    }
};

export const registrarPagamento = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { formaPagamento, valor, descricao, itens } = req.body;
        if (!formasPagamento.includes(formaPagamento)) {
            return res.status(400).json({ msg: "Forma de pagamento inválida" });
        }

        const resultado = await sequelize.transaction(
            { type: Transaction.TYPES.IMMEDIATE },
            async transaction => {
                const caixaAberto = await Caixa.findOne({
                    where: { status: "aberto" },
                    transaction
                });
                if (!caixaAberto) {
                    return { erro: "Não é possível receber pagamento com o caixa fechado", status: 400 };
                }

                const pedido = await Pedido.findByPk(id, {
                    include: [
                        { model: PagamentoPedido, as: "pagamentos" },
                        { model: ItemPedido, as: "itens" }
                    ],
                    transaction
                });
                if (!pedido) return { erro: "Pedido não encontrado", status: 404 };

                const total = emCentavos(pedido.total);
                const jaPago = (pedido.pagamentos || []).reduce((soma, p) => soma + emCentavos(p.valor), 0);
                const saldo = total - jaPago;
                const recebido = valor === undefined ? saldo : emCentavos(valor);
                if (!Number.isFinite(recebido) || recebido <= 0) {
                    return { erro: "Informe um valor de pagamento válido", status: 400 };
                }
                if (recebido > saldo) {
                    return {
                        erro: `O pagamento excede o saldo de R$ ${(saldo / 100).toFixed(2)}`,
                        status: 400
                    };
                }

                const resultadoAlocacao = criarAlocacoes(
                    itens,
                    recebido,
                    pedido.itens || [],
                    pedido.pagamentos || []
                );
                if (resultadoAlocacao.erro) {
                    return { erro: resultadoAlocacao.erro, status: 400 };
                }

                await PagamentoPedido.create({
                    pedidoId: pedido.id,
                    caixaId: caixaAberto.id,
                    valor: recebido / 100,
                    formaPagamento,
                    descricao: descricao ? String(descricao).slice(0, 120) : null,
                    itens: resultadoAlocacao.alocacoes.length ? JSON.stringify(resultadoAlocacao.alocacoes) : null
                }, { transaction });
                const quitado = jaPago + recebido === total;
                await pedido.update({
                    status: quitado ? "pago" : pedido.status,
                    formaPagamento: quitado && jaPago === 0 ? formaPagamento : null
                }, { transaction });

                const saldoRestante = saldo - recebido;
                return {
                    msg: saldoRestante === 0 ? "Conta paga com sucesso" : "Pagamento parcial registrado",
                    valorPago: recebido / 100,
                    saldoRestante: saldoRestante / 100,
                    quitado: saldoRestante === 0
                };
            }
        );

        if ("erro" in resultado) {
            return res.status(resultado.status || 400).json({ msg: resultado.erro });
        }
        return res.json({
            ...resultado
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao registrar pagamento" });
    }
};

export const atualizarFormaPagamento = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { formaPagamento, pagamentoId } = req.body;

        if (!formasPagamento.includes(formaPagamento)) {
            return res.status(400).json({ msg: "Forma de pagamento inválida" });
        }

        const pedido = await Pedido.findByPk(id, {
            include: [{ model: PagamentoPedido, as: "pagamentos" }]
        });
        if (!pedido) return res.status(404).json({ msg: "Pedido não encontrado" });

        const pagamentos = pedido.pagamentos || [];
        let pagamento: PagamentoPedido | undefined;

        if (pagamentoId !== undefined && pagamentoId !== null && pagamentoId !== "") {
            const idNumerico = Number(pagamentoId);
            if (!Number.isInteger(idNumerico)) {
                return res.status(400).json({ msg: "Pagamento inválido" });
            }
            pagamento = pagamentos.find(registro => registro.id === idNumerico);
            if (!pagamento) {
                return res.status(404).json({ msg: "Pagamento não encontrado neste pedido" });
            }
        } else if (pagamentos.length === 1) {
            pagamento = pagamentos[0];
        } else if (pagamentos.length > 1) {
            return res.status(400).json({ msg: "Selecione qual pagamento deseja alterar" });
        }

        await sequelize.transaction(async transaction => {
            if (pagamento) {
                await pagamento.update({ formaPagamento }, { transaction });

                const formasAtualizadas = new Set(
                    pagamentos.map(registro => registro.id === pagamento!.id
                        ? formaPagamento
                        : registro.formaPagamento)
                );
                await pedido.update({
                    formaPagamento: formasAtualizadas.size === 1 ? formaPagamento : null
                }, { transaction });
            } else {
                // Compatibilidade com pedidos antigos, criados antes dos pagamentos detalhados.
                await pedido.update({ formaPagamento }, { transaction });
            }
        });

        return res.json({
            msg: "Forma de pagamento atualizada com sucesso",
            pedidoId: pedido.id,
            pagamentoId: pagamento?.id || null,
            formaPagamento
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao atualizar forma de pagamento" });
    }
};

export const adicionarItem = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { produtoId, quantidade } = req.body;

        const pedido = await Pedido.findByPk(id, {
            include: [{ model: PagamentoPedido, as: "pagamentos" }]
        });
        if (!pedido) return res.status(404).json({ msg: "Pedido não encontrado" });
        if (pedido.status === "pago" || pedido.pagamentos?.length) {
            return res.status(400).json({ msg: "Não é possível alterar itens após registrar pagamento" });
        }

        const produto = await Produto.findByPk(produtoId);
        if (!produto) return res.status(404).json({ msg: "Produto não encontrado" });

        await ItemPedido.create({
            pedidoId: pedido.id,
            produtoId: produto.id,
            descricao: produto.nome,
            quantidade,
            precoUnitario: produto.preco
        });

        const itens = await ItemPedido.findAll({ where: { pedidoId: pedido.id } });
        const totalAtualizado = itens.reduce(
            (acc, item) => acc + item.precoUnitario * item.quantidade,
            0
        );

        await pedido.update({ total: totalAtualizado });

        return res.json({ msg: "Item adicionado ao pedido", totalAtualizado });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao adicionar item" });
    }
};

export const removerItem = async (req: Request, res: Response) => {
    try {
        const { pedidoId, itemId } = req.params;
        const pedido = await Pedido.findByPk(pedidoId, {
            include: [{ model: PagamentoPedido, as: "pagamentos" }]
        });
        if (!pedido) return res.status(404).json({ msg: "Pedido não encontrado" });
        if (pedido.status === "pago" || pedido.pagamentos?.length) {
            return res.status(400).json({ msg: "Não é possível alterar itens após registrar pagamento" });
        }

        const item = await ItemPedido.findOne({ where: { id: itemId, pedidoId } });
        if (!item) return res.status(404).json({ msg: "Item não encontrado" });

        await item.destroy();

        const itensRestantes = await ItemPedido.findAll({ where: { pedidoId } });
        const totalAtualizado = itensRestantes.reduce(
            (acc, i) => acc + i.precoUnitario * i.quantidade,
            0
        );

        await Pedido.update({ total: totalAtualizado }, { where: { id: pedidoId } });

        return res.json({ msg: "Item removido com sucesso", totalAtualizado });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao remover item" });
    }
};

export const buscarPedidoPorId = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const pedido = await Pedido.findByPk(id, {
            include: [
                { model: ItemPedido, as: "itens" },
                { model: Cliente, attributes: ["nome"] },
                { model: PagamentoPedido, as: "pagamentos" }
            ]
        });

        if (!pedido) return res.status(404).json({ msg: "Pedido não encontrado" });

        const pedidoJson = pedido.toJSON() as any;
        const valoresPagos = calcularValoresPagosPorItem(pedido.pagamentos || [], pedido.itens || []);
        pedidoJson.itens = (pedido.itens || []).map(item => {
            const itemJson = item.toJSON() as any;
            const valorTotal = emCentavos(item.precoUnitario * item.quantidade);
            const valorPago = Math.min(valorTotal, valoresPagos.get(item.id) || 0);
            return {
                ...itemJson,
                valorTotal: valorTotal / 100,
                valorPago: valorPago / 100,
                saldoPagamento: (valorTotal - valorPago) / 100
            };
        });

        return res.json(pedidoJson);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao buscar pedido" });
    }

};



