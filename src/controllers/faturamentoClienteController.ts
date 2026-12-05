import type { Request, Response } from "express";
import { Cliente } from "../models/cliente.js";
import { consultarFaturamentoCliente, ErroConsultaFaturamento } from "../services/faturamentoCliente.js";
import { gerarFaturamentoPdf, nomeArquivoFaturamento } from "../services/faturamentoPdf.js";

export async function listarClientes(_req: Request, res: Response) {
    try {
        const clientes = await Cliente.findAll({ attributes: ["id", "nome"], order: [["nome", "ASC"], ["id", "ASC"]] });
        return res.set("Cache-Control", "no-store").json(clientes);
    } catch (erro) {
        console.error("Erro ao listar clientes do faturamento:", erro);
        return res.status(500).json({ msg: "Não foi possível carregar os clientes." });
    }
}

async function responderFaturamento(req: Request, res: Response, pdf: boolean) {
    try {
        const dados = await consultarFaturamentoCliente(req.params.clienteId, req.query.dataInicio, req.query.dataFim);
        res.set("Cache-Control", "no-store");
        if (!pdf) return res.json(dados);

        const documento = await gerarFaturamentoPdf(dados);
        const disposicao = req.query.download === "1" ? "attachment" : "inline";
        return res.type("application/pdf")
            .set("Access-Control-Expose-Headers", "Content-Disposition")
            .set("Content-Disposition", `${disposicao}; filename="${nomeArquivoFaturamento(dados)}"`)
            .send(documento);
    } catch (erro) {
        if (erro instanceof ErroConsultaFaturamento) return res.status(erro.status).json({ msg: erro.message });
        console.error("Erro no faturamento por cliente:", erro);
        return res.status(500).json({ msg: "Não foi possível carregar o faturamento por cliente." });
    }
}

export const consultar = (req: Request, res: Response) => responderFaturamento(req, res, false);
export const exportarPdf = (req: Request, res: Response) => responderFaturamento(req, res, true);
