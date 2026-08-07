import { Request, Response } from "express";
import { Caixa } from "../models/caixa.js";
import { obterResumoCaixa } from "../services/caixaService.js";

export const historicoCaixa = async (_req: Request, res: Response) => {
    try {
        const caixas = await Caixa.findAll({ order: [["dataAbertura", "DESC"]] });

        const resultado = await Promise.all(
            caixas.map(async caixa => {
                const resumo = await obterResumoCaixa(caixa);
                return {
                    caixaId: caixa.id,
                    status: caixa.status,
                    dataAbertura: caixa.dataAbertura,
                    dataFechamento: caixa.dataFechamento,
                    ...resumo,
                    // Mantém o formato antigo disponível para integrações existentes.
                    pedido: resumo.movimentacoes.map(movimentacao => ({
                        id: movimentacao.pedidoId,
                        cliente: movimentacao.cliente,
                        total: movimentacao.valorRecebido,
                        formaPagamento: movimentacao.formaPagamento,
                        data: movimentacao.data,
                        itens: movimentacao.itens
                    }))
                };
            })
        );

        return res.json(resultado);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao buscar histórico do caixa", error });
    }
};
