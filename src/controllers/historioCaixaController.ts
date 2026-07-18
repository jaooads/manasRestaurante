import { Request, Response } from "express";
import { Caixa } from "../models/caixa.js";
import { Pedido } from "../models/pedido.js";
import { Cliente } from "../models/cliente.js";
import { ItemPedido } from "../models/itemPedido.js";
import { PagamentoPedido } from "../models/pagamentoPedido.js";


export const historicoCaixa = async (_req: Request, res: Response) => {
    try {
        const caixas = await Caixa.findAll({ order: [["dataAbertura", "DESC"]] });

        const resultado = await Promise.all(
            caixas.map(async (caixa) => {
                const pedidos = await Pedido.findAll({
                    where: { caixaId: caixa.id, status: "pago" },
                    include: [
                        { model: Cliente, attributes: ["nome"] },
                        { model: ItemPedido, as: "itens", attributes: ["descricao", "quantidade"] },
                        { model: PagamentoPedido, as: "pagamentos" }
                    ]
                });

                const totaisPorPagamento = {
                    dinheiro: 0,
                    cartao: 0,
                    pix: 0,
                };

                pedidos.forEach(p => {
                    if (p.pagamentos?.length) {
                        p.pagamentos.forEach(pg => {
                            if (pg.formaPagamento in totaisPorPagamento) {
                                totaisPorPagamento[pg.formaPagamento as keyof typeof totaisPorPagamento] += Number(pg.valor);
                            }
                        });
                    } else if (p.formaPagamento === "dinheiro") totaisPorPagamento.dinheiro += p.total;
                    else if (p.formaPagamento === "cartao") totaisPorPagamento.cartao += p.total;
                    else if (p.formaPagamento === "pix") totaisPorPagamento.pix += p.total;
                });

                return {
                    caixaId: caixa.id,
                    status: caixa.status,
                    dataAbertura: caixa.dataAbertura,
                    dataFechamento: caixa.dataFechamento,
                    totalVendido: caixa.totalVendido || 0,
                    totaisPorPagamento,
                    pedido: pedidos.map(p => ({
                        id: p.id,
                        cliente: p.Cliente?.nome,
                        total: p.total,
                        formaPagamento: p.formaPagamento,
                        pagamentos: p.pagamentos,
                        data: p.data,
                        itens: p.itens?.map(i => ({
                            descricao: i.descricao,
                            quantidade: i.quantidade
                        })) || []
                    }))
                };
            })
        );

        return res.json(resultado);

        console.log(resultado)
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao buscar histórico do caixa", error });
    }
};
