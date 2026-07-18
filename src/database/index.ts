// src/database/index.ts
import { sequelize } from "./database.js";
import "../models/cliente.js";
import "../models/produto.js";
import "../models/pedido.js";
import "../models/itemPedido.js";
import "../models/caixa.js";
import "../models/relatorio.js";
import "../models/pagamentoPedido.js";
import { databasePath } from "./database.js";
import { existsSync, statSync } from "fs";
import { criarBackupPreAtualizacao } from "./backup.js";

const tabelasAplicacao = [
    "clientes",
    "produtos",
    "pedidos",
    "itens_pedido",
    "caixas",
    "relatorios",
    "pagamentos_pedido"
];

async function recuperarSincronizacaoInterrompida() {
    const queryInterface = sequelize.getQueryInterface();
    const tabelas = (await queryInterface.showAllTables()).map(String);

    for (const tabela of tabelasAplicacao) {
        const temporaria = `${tabela}_backup`;
        if (!tabelas.includes(temporaria)) continue;

        if (tabelas.includes(tabela)) {
            // O Sequelize usa *_backup como tabela transitória ao alterar SQLite.
            // Se as duas existem, a tabela real é a fonte válida e a transitória ficou órfã.
            await queryInterface.dropTable(temporaria);
            console.log(`Tabela temporária órfã removida: ${temporaria}`);
        } else {
            // Se só a transitória existe, a alteração parou depois de remover a original.
            await queryInterface.renameTable(temporaria, tabela);
            console.log(`Tabela recuperada após sincronização interrompida: ${tabela}`);
        }
    }
}

export const connectDB = async () => {
    try {
        const bancoExistente = existsSync(databasePath) && statSync(databasePath).size > 0;
        await sequelize.authenticate();
        console.log("Conectado ao banco SQLite com sucesso!");
        if (bancoExistente) {
            try {
                const backup = await criarBackupPreAtualizacao();
                if (backup) console.log("Backup de segurança criado em:", backup);
            } catch (backupError) {
                console.error("Não foi possível criar o backup preventivo:", backupError);
                throw new Error("Inicialização cancelada para proteger o banco de dados");
            }
        }
        await recuperarSincronizacaoInterrompida();
        await sequelize.query("PRAGMA foreign_keys = OFF");
        try {
            await sequelize.sync({ alter: true });
        } finally {
            await sequelize.query("PRAGMA foreign_keys = ON");
        }
        const [violacoes] = await sequelize.query("PRAGMA foreign_key_check");
        if (Array.isArray(violacoes) && violacoes.length > 0) {
            throw new Error(`Foram encontradas ${violacoes.length} referências inválidas após a atualização do banco`);
        }
        console.log("Tabelas sincronizadas!");
    } catch (error) {
        console.error("Erro ao conectar no banco:", error);
        throw error;
    }
};
