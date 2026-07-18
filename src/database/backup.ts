import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "fs";
import path from "path";
import { databasePath, sequelize } from "./database.js";

const LIMITE_BACKUPS = 30;

export const backupDirectory = process.env.MANAS_BACKUP_DIR || path.join(path.dirname(databasePath), "backups");

function dataArquivo() {
    const agora = new Date();
    const parteData = agora.toISOString().slice(0, 10);
    const parteHora = agora.toTimeString().slice(0, 8).replace(/:/g, "-");
    const milissegundos = String(agora.getMilliseconds()).padStart(3, "0");
    return `${parteData}_${parteHora}-${milissegundos}`;
}

function nomeSeguro(valor: string) {
    return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]/g, "-");
}

function rotacionarBackups() {
    const arquivos = readdirSync(backupDirectory)
        .filter(nome => nome.endsWith(".sqlite"))
        .map(nome => ({ nome, caminho: path.join(backupDirectory, nome) }))
        .sort((a, b) => statSync(b.caminho).mtimeMs - statSync(a.caminho).mtimeMs);

    arquivos.slice(LIMITE_BACKUPS).forEach(arquivo => unlinkSync(arquivo.caminho));
}

export async function criarBackupBanco(motivo = "manual") {
    if (!existsSync(databasePath)) throw new Error("Banco de dados ainda não foi criado");
    mkdirSync(backupDirectory, { recursive: true });
    const destino = path.join(backupDirectory, `database_${dataArquivo()}_${nomeSeguro(motivo)}.sqlite`);
    await sequelize.query(`VACUUM INTO ${sequelize.escape(destino)}`);
    rotacionarBackups();
    return destino;
}

export async function criarBackupPreAtualizacao() {
    const versao = nomeSeguro(process.env.MANAS_APP_VERSION || "desenvolvimento");
    mkdirSync(backupDirectory, { recursive: true });
    const marcador = `_pre-atualizacao-v${versao}.sqlite`;
    if (readdirSync(backupDirectory).some(nome => nome.endsWith(marcador))) return null;
    return criarBackupBanco(`pre-atualizacao-v${versao}`);
}

export function obterInformacoesBackup() {
    mkdirSync(backupDirectory, { recursive: true });
    const arquivos = readdirSync(backupDirectory)
        .filter(nome => nome.endsWith(".sqlite"))
        .map(nome => ({ nome, caminho: path.join(backupDirectory, nome), data: statSync(path.join(backupDirectory, nome)).mtime }))
        .sort((a, b) => b.data.getTime() - a.data.getTime());
    return { pasta: backupDirectory, quantidade: arquivos.length, ultimo: arquivos[0] || null };
}
