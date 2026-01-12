import { Request, Response } from "express";
import { Produto } from "../models/produto.js";

export const criarProduto = async (req: Request, res: Response) => {
    try {
        const { nome, preco } = req.body;

        if (!nome || preco == null) return res.status(400).json({ msg: "Nome e preço obrigatórios" });

        const produto = await Produto.create({ nome, preco });

        return res.status(201).json({ msg: "Produto criado", produto });

    } catch (error) {
        console.error("Erro ao criar produto:", error);
        return res.status(500).json({ msg: "Erro ao criar produto" });
    }
};

export const listarProdutos = async (_req: Request, res: Response) => {
    try {
        const produtos = await Produto.findAll();
        return res.json(produtos);
    } catch (error) {
        console.error("Erro ao listar produtos:", error);
        return res.status(500).json({ msg: "Erro ao listar produtos" });
    }
};

export const editarProduto = async (req: Request, res: Response) => {
    try {
        const { id, nome, preco } = req.body; 

        if (!id) {
            return res.status(400).json({ msg: "ID do produto é obrigatório" });
        }

        const produto = await Produto.findByPk(id);
        console.log("PRODUTO:", produto);

        if (!produto) {
            return res.status(404).json({ msg: "Produto não encontrado" });
        }

        if (nome !== undefined) produto.nome = nome;
        if (preco !== undefined) produto.preco = preco;

        await produto.save();

        return res.json({ msg: "Produto atualizado", produto });
    } catch (error) {
        console.log("AQUI", error);
        console.error("Erro ao editar produto:", error);
        return res.status(500).json({ msg: "Erro ao editar produto" });
    }
};