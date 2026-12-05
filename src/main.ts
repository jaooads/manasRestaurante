import electron from "electron";
import path from "path";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readSync, unlinkSync } from "fs";
import { fileURLToPath, pathToFileURL } from "url";
import electronUpdater from "electron-updater";

const { app, BrowserWindow, dialog, ipcMain, shell } = electron;
let mainWindow: InstanceType<typeof BrowserWindow> | null;
const { autoUpdater } = electronUpdater;

// Corrige __dirname no ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let databasePath = "";
let backupDirectory = "";
let ultimoStatusAtualizacao: Record<string, unknown> = {
  estado: "aguardando",
  mensagem: "Clique para verificar se existe uma nova versão."
};

function prepararArmazenamento() {
  const dataDirectory = app.isPackaged
    ? path.join(app.getPath("userData"), "dados")
    : process.cwd();
  databasePath = path.join(dataDirectory, "database.sqlite");
  backupDirectory = app.isPackaged
    ? path.join(app.getPath("documents"), "ManasRestaurante", "Backups")
    : path.join(process.cwd(), "backups");

  mkdirSync(dataDirectory, { recursive: true });
  mkdirSync(backupDirectory, { recursive: true });

  const importacaoPendente = `${databasePath}.importacao-pendente`;
  if (existsSync(importacaoPendente)) {
    copyFileSync(importacaoPendente, databasePath);
    unlinkSync(importacaoPendente);
  }

  if (app.isPackaged && !existsSync(databasePath)) {
    const candidatos = [
      path.join(process.cwd(), "database.sqlite"),
      path.join(path.dirname(app.getPath("exe")), "database.sqlite"),
      path.join(app.getAppPath(), "database.sqlite"),
      path.join(path.dirname(app.getAppPath()), "database.sqlite")
    ];
    const bancoAntigo = candidatos.find(caminho => caminho !== databasePath && existsSync(caminho));
    if (bancoAntigo) {
      copyFileSync(bancoAntigo, databasePath);
      copyFileSync(bancoAntigo, path.join(backupDirectory, `database_migracao_${Date.now()}.sqlite`));
    }
  }

  process.env.MANAS_DATABASE_PATH = databasePath;
  process.env.MANAS_BACKUP_DIR = backupDirectory;
  process.env.MANAS_APP_VERSION = app.getVersion();
  process.env.NODE_ENV = "electron";
}

function enviarStatusAtualizacao(status: Record<string, unknown>) {
  ultimoStatusAtualizacao = status;
  BrowserWindow.getAllWindows().forEach(janela => janela.webContents.send("system:update-status", status));
}

function configurarAtualizacoes() {
  if (!app.isPackaged) {
    enviarStatusAtualizacao({ estado: "desenvolvimento", mensagem: "Atualizações disponíveis apenas no aplicativo instalado." });
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("checking-for-update", () => enviarStatusAtualizacao({ estado: "verificando", mensagem: "Verificando atualizações..." }));
  autoUpdater.on("update-available", info => enviarStatusAtualizacao({
    estado: "baixando",
    mensagem: `Baixando a versão ${info.version}...`,
    versaoDisponivel: info.version
  }));
  autoUpdater.on("download-progress", progresso => enviarStatusAtualizacao({
    estado: "baixando",
    mensagem: `Baixando atualização: ${Math.round(progresso.percent)}%`,
    percentual: Math.round(progresso.percent)
  }));
  autoUpdater.on("update-not-available", info => enviarStatusAtualizacao({
    estado: "atualizado",
    mensagem: `O sistema já está atualizado na versão ${info.version}.`
  }));
  autoUpdater.on("update-downloaded", info => enviarStatusAtualizacao({
    estado: "pronto",
    mensagem: `Versão ${info.version} pronta. Reinicie para instalar.`,
    versaoDisponivel: info.version
  }));
  autoUpdater.on("error", error => enviarStatusAtualizacao({
    estado: "erro",
    mensagem: `Não foi possível atualizar: ${error.message}`
  }));

  setTimeout(() => autoUpdater.checkForUpdates().catch(console.error), 5000);
}

function configurarComunicacaoSistema() {
  ipcMain.handle("system:get-info", async () => {
    const { obterInformacoesBackup } = await import("./database/backup.js");
    return {
      versao: app.getVersion(),
      instalado: app.isPackaged,
      banco: databasePath,
      backups: obterInformacoesBackup(),
      atualizacao: ultimoStatusAtualizacao
    };
  });

  ipcMain.handle("system:create-backup", async () => {
    const { criarBackupBanco } = await import("./database/backup.js");
    const caminho = await criarBackupBanco("manual");
    return { caminho };
  });

  ipcMain.handle("system:open-backups", async () => shell.openPath(backupDirectory));

  ipcMain.handle("system:check-updates", async () => {
    if (!app.isPackaged) return { estado: "desenvolvimento", mensagem: "Instale o aplicativo para testar atualizações." };
    await autoUpdater.checkForUpdates();
    return { estado: "verificando", mensagem: "Verificando atualizações..." };
  });

  ipcMain.handle("system:install-update", () => {
    if (app.isPackaged) autoUpdater.quitAndInstall();
  });

  ipcMain.handle("system:import-database", async () => {
    const selecao = await dialog.showOpenDialog({
      title: "Selecionar banco de dados antigo",
      properties: ["openFile"],
      filters: [{ name: "Banco SQLite", extensions: ["sqlite", "sqlite3", "db"] }]
    });
    if (selecao.canceled || !selecao.filePaths[0]) return { cancelado: true };
    const bancoSelecionado = selecao.filePaths[0];
    if (path.resolve(bancoSelecionado) === path.resolve(databasePath)) {
      dialog.showErrorBox("Banco já está em uso", "Selecione um banco antigo diferente do banco atual.");
      return { cancelado: true };
    }
    const descritor = openSync(bancoSelecionado, "r");
    const cabecalho = Buffer.alloc(16);
    readSync(descritor, cabecalho, 0, 16, 0);
    closeSync(descritor);
    if (cabecalho.toString("utf8") !== "SQLite format 3\u0000") {
      dialog.showErrorBox("Arquivo inválido", "O arquivo selecionado não é um banco SQLite válido.");
      return { cancelado: true };
    }

    const confirmacao = await dialog.showMessageBox({
      type: "warning",
      buttons: ["Cancelar", "Importar e reiniciar"],
      defaultId: 0,
      cancelId: 0,
      title: "Importar banco de dados",
      message: "O banco atual será substituído após um backup de segurança. Deseja continuar?"
    });
    if (confirmacao.response !== 1) return { cancelado: true };

    const { criarBackupBanco } = await import("./database/backup.js");
    await criarBackupBanco("antes-importacao");
    copyFileSync(bancoSelecionado, `${databasePath}.importacao-pendente`);
    app.relaunch();
    app.exit(0);
    return { reiniciando: true };
  });
}

async function startServer() {
  const devServerPath = path.join(__dirname, "../src/server.js");
  const buildServerPath = path.join(__dirname, "server.js");

  const serverPath = existsSync(buildServerPath)
    ? buildServerPath
    : devServerPath;

  if (existsSync(serverPath)) {
    const serverURL = pathToFileURL(serverPath).href;
    const serverModule = await import(serverURL);
    await serverModule.startServer();
    console.log("Servidor iniciado em:", serverPath);
  } else {
    console.error("Servidor não encontrado em:", serverPath);
  }
}

function createWindow() {
  const iconPath = app.isPackaged
    ? path.join(app.getAppPath(), "assets", "icon.png")
    : path.join(__dirname, "../assets/icon.png");

  mainWindow = new BrowserWindow({
    width: 1024,
    height: 768,
    show: false,
    icon: iconPath,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false,
      plugins: true,
    },
  });

  const devPath = path.join(__dirname, "../src/front/index.html");
  const buildPath = path.join(__dirname, "front/index.html");
  const indexPath = existsSync(devPath) ? devPath : buildPath;

  mainWindow.loadFile(indexPath);

  mainWindow.on("ready-to-show", () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  mainWindow.on("focus", () => {
    mainWindow?.webContents.focus();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    app.setAppUserModelId("com.manasrestaurante.app");
    prepararArmazenamento();
    await startServer();
    configurarComunicacaoSistema();
    createWindow();
    configurarAtualizacoes();
  } catch (error) {
    console.error(error);
    dialog.showErrorBox("Erro ao iniciar o sistema", "O sistema foi interrompido para proteger seus dados. Consulte o suporte antes de tentar novamente.");
    app.quit();
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
