import { Request, Response } from "express";
import { Transaction } from "sequelize";
import { sequelize } from "../database/database.js";
import { Caixa } from "../models/caixa.js";
import { ItemPedido } from "../models/itemPedido.js";
import { Pedido } from "../models/pedido.js";
import { obterResumoCaixa } from "../services/caixaService.js";

export const abrirCaixa = async (_req: Request, res: Response) => {
    try {
        const caixa = await sequelize.transaction(
            { type: Transaction.TYPES.IMMEDIATE },
            async transaction => {
                const caixaAberto = await Caixa.findOne({
                    where: { status: "aberto" },
                    transaction
                });
                if (caixaAberto) return null;

                return Caixa.create({
                    status: "aberto",
                    dataAbertura: new Date(),
                    totalVendido: 0
                }, { transaction });
            }
        );

        if (!caixa) return res.status(400).json({ msg: "Já existe um caixa aberto" });
        return res.status(201).json({ msg: "Caixa aberto com sucesso", caixaId: caixa.id });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao abrir caixa" });
    }
};

export const fecharCaixa = async (_req: Request, res: Response) => {
    try {
        const resultado = await sequelize.transaction(
            { type: Transaction.TYPES.IMMEDIATE },
            async transaction => {
                const caixa = await Caixa.findOne({
                    where: { status: "aberto" },
                    transaction
                });
                if (!caixa) return null;

                const resumo = await obterResumoCaixa(caixa, transaction);
                await caixa.update({
                    totalVendido: resumo.totalVendido,
                    status: "fechado",
                    dataFechamento: new Date()
                }, { transaction });

                return resumo;
            }
        );

        if (!resultado) return res.status(400).json({ msg: "Não há caixa aberto" });
        return res.json({
            msg: "Caixa fechado",
            totalVendido: resultado.totalVendido,
            totaisPorPagamento: resultado.totaisPorPagamento
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao fechar caixa" });
    }
};

export const caixaAtual = async (_req: Request, res: Response) => {
    try {
        const caixa = await Caixa.findOne({
            where: { status: "aberto" },
            order: [["dataAbertura", "DESC"]]
        });

        if (!caixa) {
            return res.json({
                caixa: null,
                totalVendido: 0,
                totaisPorPagamento: { dinheiro: 0, pix: 0, cartao: 0, nota: 0 },
                movimentacoes: []
            });
        }

        const resumo = await obterResumoCaixa(caixa);
        return res.json({ caixa, ...resumo });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao carregar o caixa atual" });
    }
};

export const listarCaixas = async (_req: Request, res: Response) => {
    try {
        const caixas = await Caixa.findAll({ order: [["dataAbertura", "DESC"]] });
        return res.json(caixas);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ msg: "Erro ao listar caixas" });
    }
};

export const caixaVendas = async (_req: Request, res: Response) => {
    try {
        const vendas = await Pedido.findAll({
            where: { status: "pago" },
            include: [{ model: ItemPedido, as: "itens" }]
        });

        type ResumoItem = { quantidade: number; valor: number };
        const resumo: Record<string, Record<string, ResumoItem>> = {
            dia: {},
            semana: {},
            mes: {}
        };

        const hoje = new Date();
        const inicioDia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
        const inicioSemana = new Date(inicioDia);
        inicioSemana.setDate(inicioDia.getDate() - 7);
        const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);

        const somarItem = (map: Record<string, ResumoItem>, nome: string, qtd: number, valor: number) => {
            if (!map[nome]) map[nome] = { quantidade: 0, valor: 0 };
            map[nome].quantidade += qtd;
            map[nome].valor += valor;
        };

        vendas.forEach(pedido => {
            const dataPedido = new Date(pedido.data);
            const dataNormalizada = new Date(dataPedido.getFullYear(), dataPedido.getMonth(), dataPedido.getDate());

            pedido.itens?.forEach(item => {
                const { descricao, quantidade, precoUnitario } = item;
                const valorTotal = quantidade * precoUnitario;

                if (dataNormalizada.getTime() === inicioDia.getTime()) {
                    somarItem(resumo.dia, descricao, quantidade, valorTotal);
                }
                if (dataNormalizada >= inicioSemana) {
                    somarItem(resumo.semana, descricao, quantidade, valorTotal);
                }
                if (dataNormalizada >= inicioMes) {
                    somarItem(resumo.mes, descricao, quantidade, valorTotal);
                }
            });
        });

        return res.json(resumo);
    } catch (error) {
        console.error("Erro caixaVendas:", error);
        return res.status(400).json({ error: "Erro ao carregar vendas" });
    }
};
