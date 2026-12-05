import { Op } from "sequelize";
import { sequelize } from "../database/database.js";
import { Cliente } from "../models/cliente.js";
import { Pedido } from "../models/pedido.js";
import { centavos, fusoFaturamento, pagamentosDoPedido } from "./faturamentoValores.js";

const diaLocal = new Intl.DateTimeFormat("sv-SE", { timeZone: fusoFaturamento, dateStyle: "short" });

export class ErroConsultaFaturamento extends Error {
    constructor(public status: number, mensagem: string) {
        super(mensagem);
    }
}

export interface LinhaFaturamento {
    data: string;
    descricao: string;
    quantidade: number | null;
    unitario: number | null;
    total: number;
}

export interface FaturamentoCliente {
    cliente: { id: number; nome: string };
    dataInicio: string;
    dataFim: string;
    resumo: { pedidos: number; itens: number; total: number; recebido: number; emAberto: number };
    pedidos: Array<{
        id: number;
        data: string;
        status: Pedido["status"];
        total: number;
        recebido: number;
        emAberto: number;
    }>;
    linhas: LinhaFaturamento[];
}

function validarData(valor: unknown): string {
    if (typeof valor === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(valor)) {
        const data = new Date(`${valor}T00:00:00Z`);
        if (Number.isFinite(+data) && data.toISOString().slice(0, 10) === valor) return valor;
    }
    throw new ErroConsultaFaturamento(400, "Informe datas válidas para o período.");
}

function limiteLocal(data: string, exclusivo: boolean) {
    const utc = Date.parse(`${data}T00:00:00Z`);
    const diaAlvo = Number(data.replaceAll("-", ""));
    let inicio = utc - 86400000;
    let fim = utc + 172800000;
    // Encontra a mudança de dia inclusive quando o horário de verão suprime 00:00.
    while (inicio < fim) {
        const meio = Math.floor((inicio + fim) / 2);
        const dia = Number(diaLocal.format(meio).replaceAll("-", ""));
        if (dia < diaAlvo || (exclusivo && dia === diaAlvo)) {
            inicio = meio + 1;
        } else {
            fim = meio;
        }
    }
    return new Date(inicio);
}

export async function consultarFaturamentoCliente(id: unknown, inicio: unknown, fim: unknown): Promise<FaturamentoCliente> {
    if (typeof id !== "string" || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
        throw new ErroConsultaFaturamento(400, "Cliente inválido.");
    }
    const dataInicio = validarData(inicio);
    const dataFim = validarData(fim);
    if (dataInicio > dataFim) throw new ErroConsultaFaturamento(400, "A data inicial deve ser anterior ou igual à final.");

    return sequelize.transaction(async transaction => {
        const cliente = await Cliente.findByPk(Number(id), { transaction });
        if (!cliente) throw new ErroConsultaFaturamento(404, "Cliente não encontrado.");

        const registros = await Pedido.findAll({
            where: {
                clienteId: cliente.id,
                status: { [Op.in]: ["em_preparo", "concluido", "pago"] },
                data: { [Op.gte]: limiteLocal(dataInicio, false), [Op.lt]: limiteLocal(dataFim, true) }
            },
            include: [
                { association: "itens", separate: true, order: [["id", "ASC"]] },
                { association: "pagamentos", separate: true }
            ],
            order: [["data", "ASC"], ["id", "ASC"]],
            transaction
        });

        const resumo = { pedidos: registros.length, itens: 0, total: 0, recebido: 0, emAberto: 0 };
        const linhas = new Map<string, LinhaFaturamento>();
        const pedidos = registros.map(pedido => {
            const data = diaLocal.format(pedido.data);
            const total = centavos(pedido.total);
            const recebido = pagamentosDoPedido(pedido).reduce((soma, pagamento) => soma + pagamento.valor, 0);
            const emAberto = Math.max(0, total - recebido);
            resumo.total += total;
            resumo.recebido += recebido;
            resumo.emAberto += emAberto;

            let subtotal = 0;
            for (const item of pedido.itens || []) {
                const unitario = centavos(item.precoUnitario);
                const valor = centavos(item.precoUnitario * item.quantidade);
                const chave = JSON.stringify([data, item.produtoId, item.descricao, Number(item.precoUnitario)]);
                const linha = linhas.get(chave) ?? { data, descricao: item.descricao, quantidade: 0, unitario, total: 0 };
                linha.quantidade = (linha.quantidade ?? 0) + item.quantidade;
                linha.total += valor;
                linhas.set(chave, linha);
                subtotal += valor;
                resumo.itens += item.quantidade;
            }

            const ajuste = total - subtotal;
            if (ajuste) {
                const descricao = !pedido.itens?.length ? `Consumo do pedido #${pedido.id}` : `Ajuste registrado no pedido #${pedido.id}`;
                linhas.set(`pedido-${pedido.id}`, { data, descricao, quantidade: null, unitario: null, total: ajuste });
            }

            return { id: pedido.id, data, status: pedido.status, total, recebido, emAberto };
        });

        return { cliente: { id: cliente.id, nome: cliente.nome }, dataInicio, dataFim, resumo, pedidos, linhas: [...linhas.values()] };
    });
}
