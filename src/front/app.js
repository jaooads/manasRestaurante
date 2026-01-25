// app.js (atualizado)

const produtoSelect = document.getElementById("produtoSelect");
const pedidoForm = document.getElementById("pedidoForm");
const pedidosTableBody = document.querySelector("#pedidosTable tbody");
const pedidoItensList = document.getElementById("pedidoItensList");

let produtos = [];
let pedidoItens = [];

function mostrarNotificacao(msg, tipo = "success") {
    const notif = document.createElement("div");
    notif.className = "notificacao";
    notif.textContent = msg;
    notif.style.backgroundColor = tipo === "error" ? "#ef4444" : "#4CAF50";
    document.body.appendChild(notif);
    setTimeout(() => notif.remove(), 2500);
}

function parseBRL(v) {
    const s = (v ?? "").toString().replace(/[^\d.,-]/g, "").trim();
    if (!s) return 0;
  
    const hasDot = s.includes(".");
    const hasComma = s.includes(",");
  
    // Ex: 1.234,56 (BR)
    if (hasDot && hasComma) {
      return Number(s.replace(/\./g, "").replace(",", "."));
    }
  
    // Ex: 27.00 (US) -> mantém ponto como decimal
    if (hasDot && !hasComma) {
      return Number(s);
    }
  
    // Ex: 27,00 (BR) -> vírgula decimal
    if (hasComma && !hasDot) {
      return Number(s.replace(",", "."));
    }
  
    // Ex: "27"
    return Number(s);
  }
  

function formatBRL(n) {
    return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function parseDateTimeBR(str) {
    const s = (str || "").trim();
    const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4}),?\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return null;
    const dd = Number(m[1]);
    const mm = Number(m[2]) - 1;
    const yyyy = Number(m[3]);
    const hh = Number(m[4]);
    const mi = Number(m[5]);
    const ss = Number(m[6] || "0");
    return new Date(yyyy, mm, dd, hh, mi, ss);
}

function statusToKey(txt) {
    const t = (txt || "").toLowerCase().trim();
    if (t.includes("preparo")) return "em_preparo";
    if (t.includes("conclu")) return "concluido";
    if (t.includes("pago")) return "pago";
    if (t.includes("aberto")) return "aberto";
    return t.replace(/\s+/g, "_") || "aberto";
}

function ensureBadge(td, key, label) {
    if (!td) return;
    if (td.querySelector(".badge")) return;
    const span = document.createElement("span");
    span.className = `badge badge-${key}`;
    span.textContent = (label || td.textContent || "").trim();
    td.textContent = "";
    td.appendChild(span);
}

function ensureTempo(tdDataHora) {
    if (!tdDataHora) return;
    if (tdDataHora.querySelector(".tempo")) return;
    const dt = parseDateTimeBR(tdDataHora.childNodes[0]?.textContent || tdDataHora.textContent);
    if (!dt) return;
    const mins = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 60000));
    const tempo = document.createElement("span");
    tempo.className = "tempo";
    tempo.textContent = `${mins} min`;
    tdDataHora.appendChild(tempo);
}

function ensurePills(tdItens) {
    if (!tdItens) return;
    if (tdItens.querySelector(".pill")) return;
    const txt = (tdItens.textContent || "").trim();
    if (!txt) return;
    const parts = txt.split(",").map(p => p.trim()).filter(Boolean);
    if (!parts.length) return;
    tdItens.textContent = "";
    const wrap = document.createElement("div");
    wrap.className = "pills";
    parts.forEach(p => {
        const pill = document.createElement("span");
        pill.className = "pill";
        pill.textContent = p;
        wrap.appendChild(pill);
    });
    tdItens.appendChild(wrap);
}

function renderItensDoPedido() {
    if (!pedidoItens.length) {
        pedidoItensList.innerHTML = "";
        return;
    }
    const wrap = document.createElement("div");
    wrap.className = "pills";
    pedidoItens.forEach(i => {
        const pill = document.createElement("span");
        pill.className = "pill";
        pill.textContent = `${i.descricao} x${i.quantidade}`;
        wrap.appendChild(pill);
    });
    pedidoItensList.innerHTML = "";
    pedidoItensList.appendChild(wrap);
}

function aplicarFiltro() {
    const filtroCliente = document.getElementById("filtroCliente");
    const filtroStatus = document.getElementById("filtroStatus");
    if (!filtroCliente || !filtroStatus) return;

    const nome = (filtroCliente.value || "").toLowerCase();
    const status = filtroStatus.value;

    document.querySelectorAll("#pedidosTable tbody tr").forEach(tr => {
        const cliente = (tr.children[1]?.textContent || "").toLowerCase();
        const statusCell = (tr.children[4]?.textContent || "").toLowerCase();
        const okNome = !nome || cliente.includes(nome);
        const okStatus = !status || statusCell.includes(status.replace("_", " "));
        tr.style.display = (okNome && okStatus) ? "" : "none";
    });
}

function atualizarKPIs() {
    const elAbertos = document.getElementById("kpiAbertos");
    const elPreparo = document.getElementById("kpiPreparo");
    const elConcluidos = document.getElementById("kpiConcluidos");
    const elTotalDia = document.getElementById("kpiTotalDia");
    if (!elAbertos || !elPreparo || !elConcluidos || !elTotalDia) return;

    let abertos = 0;
    let preparo = 0;
    let concluidos = 0;
    let totalDia = 0;

    document.querySelectorAll("#pedidosTable tbody tr").forEach(tr => {
        const st = statusToKey(tr.children[4]?.textContent || "");
        const total = parseBRL(tr.children[3]?.textContent || "");
        if (st === "em_preparo") preparo++;
        else if (st === "concluido") concluidos++;
        else if (st === "pago") {
            concluidos++;
            totalDia += total;
        } else abertos++;
    });

    elAbertos.textContent = String(abertos);
    elPreparo.textContent = String(preparo);
    elConcluidos.textContent = String(concluidos);
    elTotalDia.textContent = formatBRL(totalDia);
}

function melhorarTabela() {
    document.querySelectorAll("#pedidosTable tbody tr").forEach(tr => {
        const tdItens = tr.children[2];
        const tdStatus = tr.children[4];
        const tdDataHora = tr.children[5];
        ensurePills(tdItens);
        const key = statusToKey(tdStatus?.textContent || "");
        ensureBadge(tdStatus, key, tdStatus?.textContent || "");
        ensureTempo(tdDataHora);
    });
    atualizarKPIs();
    aplicarFiltro();
}

function setTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
    const btn = document.getElementById("toggleThemeBtn");
    if (btn) btn.textContent = theme === "dark" ? "Modo Claro" : "Modo Escuro";
}

function initTheme() {
    const savedTheme = localStorage.getItem("theme") || "light";
    setTheme(savedTheme);
    const btn = document.getElementById("toggleThemeBtn");
    if (btn) {
        btn.addEventListener("click", () => {
            const current = document.documentElement.getAttribute("data-theme") || "light";
            setTheme(current === "dark" ? "light" : "dark");
        });
    }
}

function initAtalhos() {
    document.addEventListener("keydown", (e) => {
        if (e.key === "F4") {
            e.preventDefault();
            document.getElementById("irCaixaBtn")?.click();
            return;
        }

        const cliente = document.getElementById("clienteNome");
        const qtd = document.getElementById("quantidade");

        if (e.key === "Enter" && (document.activeElement === cliente || document.activeElement === qtd)) {
            e.preventDefault();
            document.getElementById("adicionarProdutoBtn")?.click();
        }

        if (e.ctrlKey && e.key === "Enter") {
            e.preventDefault();
            document.getElementById("pedidoForm")?.requestSubmit();
        }
    });
}

function initFiltros() {
    const filtroCliente = document.getElementById("filtroCliente");
    const filtroStatus = document.getElementById("filtroStatus");
    if (filtroCliente) filtroCliente.addEventListener("input", aplicarFiltro);
    if (filtroStatus) filtroStatus.addEventListener("change", aplicarFiltro);
}

document.getElementById('irCaixaBtn').addEventListener('click', () => {
    window.location.href = 'caixa.html';
});

async function carregarProdutos() {
    try {
        const res = await fetch("http://localhost:3000/api/produtos");
        produtos = await res.json();
        produtoSelect.innerHTML = produtos
            .map(p => `<option value="${p.nome}">${p.nome} - R$${p.preco}</option>`)
            .join("");
    } catch (err) {
        console.error("Erro ao carregar produtos:", err);
    }
}

document.getElementById("adicionarProdutoBtn").addEventListener("click", () => {
    const produtoNome = produtoSelect.value;
    const quantidade = Number(document.getElementById("quantidade").value);
    const produtoObj = produtos.find(p => p.nome === produtoNome);
    if (!produtoObj || quantidade <= 0) return mostrarNotificacao("Produto ou quantidade inválida", "error");

    pedidoItens.push({
        descricao: produtoObj.nome,
        quantidade,
        precoUnitario: produtoObj.preco,
        produtoId: produtoObj.id
    });

    renderItensDoPedido();
});

pedidoForm.addEventListener("submit", async e => {
    e.preventDefault();
    const clienteNome = document.getElementById("clienteNome").value;
    if (!clienteNome || pedidoItens.length === 0) return mostrarNotificacao("Preencha o cliente e adicione produtos", "error");

    const body = { clienteNome, itens: pedidoItens };

    try {
        const res = await fetch("http://localhost:3000/api/pedido", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });

        const data = await res.json();

        if (!res.ok) return mostrarNotificacao(data.msg, "error");

        pedidoItens = [];
        pedidoItensList.innerHTML = "";
        pedidoForm.reset();
        document.getElementById("quantidade").value = 1;
        carregarPedidos();
    } catch (err) {
        console.error("Erro ao criar pedido:", err);
    }
});

window.abrirModalEditar = async function (pedidoId) {
    const modal = document.getElementById("modalEditar");
    const itensDiv = document.getElementById("itensEditar");
    const produtoSelect = document.getElementById("produtoEditarSelect");

    const res = await fetch(`http://localhost:3000/api/pedidos/${pedidoId}`);
    const pedido = await res.json();

    itensDiv.innerHTML = "";
    produtoSelect.innerHTML = "";
    let itensParaRemover = [];

    pedido.itens.forEach(i => {
        const li = document.createElement("div");
        li.style.display = "flex";
        li.style.justifyContent = "space-between";
        li.style.alignItems = "center";
        li.style.marginBottom = "5px";

        const span = document.createElement("span");
        span.textContent = `${i.descricao} x${i.quantidade}`;

        const btnRemover = document.createElement("button");
        btnRemover.textContent = "🗑️";
        btnRemover.style.background = "transparent";
        btnRemover.style.border = "none";
        btnRemover.style.cursor = "pointer";
        btnRemover.style.fontSize = "16px";

        btnRemover.onclick = () => {
            if (!itensParaRemover.includes(i.id)) {
                itensParaRemover.push(i.id);
                li.style.opacity = "0.5";
            } else {
                itensParaRemover = itensParaRemover.filter(id => id !== i.id);
                li.style.opacity = "1";
            }
        };

        li.appendChild(span);
        li.appendChild(btnRemover);
        itensDiv.appendChild(li);
    });

    const resProdutos = await fetch("http://localhost:3000/api/produtos");
    const produtos = await resProdutos.json();
    produtoSelect.innerHTML = produtos
        .map(p => `<option value="${p.id}">${p.nome} - R$${p.preco}</option>`)
        .join("");

    modal.style.display = "flex";

    const btnAdicionar = document.getElementById("adicionarItemEditarBtn");
    const btnFechar = document.getElementById("fecharModalEditarBtn");
    const btnSalvarAlteracoes = document.getElementById("salvarAlteracoesBtn");

    btnAdicionar.onclick = async () => {
        const produtoId = produtoSelect.value;
        const quantidade = Number(document.getElementById("quantidadeEditar").value);
        if (!produtoId || quantidade <= 0) return mostrarNotificacao("Produto ou quantidade inválida", "error");

        await fetch(`http://localhost:3000/api/pedidos/${pedidoId}/adicionarItens`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ produtoId, quantidade })
        });

        abrirModalEditar(pedidoId);
        carregarPedidos();
    };

    btnFechar.onclick = () => {
        modal.style.display = "none";
    };

    btnSalvarAlteracoes.onclick = async () => {
        for (const itemId of itensParaRemover) {
            await fetch(`http://localhost:3000/api/pedidos/${pedidoId}/removerItem/${itemId}`, { method: "DELETE" });
        }
        abrirModalEditar(pedidoId);
        carregarPedidos();
    };
};

async function carregarPedidos() {
    try {
        const res = await fetch("http://localhost:3000/api/pedidos");
        const pedidos = await res.json();

        if (!Array.isArray(pedidos)) return;

        const hoje = new Date();
        const pedidosHoje = pedidos.filter(p => {
            const dataPedido = new Date(p.data);
            return dataPedido.getDate() === hoje.getDate() &&
                dataPedido.getMonth() === hoje.getMonth() &&
                dataPedido.getFullYear() === hoje.getFullYear();
        });

        pedidosTableBody.innerHTML = pedidosHoje.map(p => {
            const itens = p.itens || [];
            return `
                <tr>
                    <td>${p.id}</td>
                    <td>${p.Cliente.nome}</td>
                    <td>${itens.map(i => i.descricao + " x" + i.quantidade).join(", ")}</td>
                    <td>R$ ${p.total.toFixed(2)}</td>
                    <td>${p.status}</td>
                    <td>${new Date(p.data).toLocaleString("pt-BR")}</td>
                    <td>${p.formaPagamento && p.formaPagamento.trim() !== "" ? p.formaPagamento.trim().toUpperCase() : "-"}</td>
                    <td>
                        <button onclick="mudarStatus(${p.id}, '${p.status}')">Alterar Status</button>
                    </td>
                    <td>
                        <button class="editar-btn" data-id="${p.id}" onclick="abrirModalEditar(${p.id})">Editar</button>
                    </td>
                </tr>
            `;
        }).join("");

        setTimeout(melhorarTabela, 10);
    } catch (err) {
        console.error("Erro ao carregar pedidos:", err);
    }
}

async function mudarStatus(pedidoId, statusAtual) {
    let novoStatus;

    if (statusAtual === "em_preparo") {
        novoStatus = "concluido";
    } else if (statusAtual === "concluido") {
        const formaPagamento = await escolherFormaPagamento();
        if (!formaPagamento) return;
        novoStatus = "pago";

        try {
            await fetch(`http://localhost:3000/api/pedido/${pedidoId}/pagamento`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ formaPagamento })
            });
        } catch (err) {
            console.error("Erro ao registrar pagamento:", err);
            return;
        }
    } else {
        novoStatus = "em_preparo";
    }

    try {
        await fetch(`http://localhost:3000/api/pedido/${pedidoId}/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: novoStatus })
        });
        carregarPedidos();
    } catch (err) {
        console.error("Erro ao atualizar status:", err);
    }
}

function escolherFormaPagamento() {
    return new Promise((resolve) => {
        const modal = document.createElement("div");
        modal.classList.add("modal-pagamento");
        modal.innerHTML = `
            <div class="modal-conteudo">
                <h3>Selecione a forma de pagamento</h3>
                <button class="btn-pagamento" data-tipo="dinheiro">💵 Dinheiro</button>
                <button class="btn-pagamento" data-tipo="pix">⚡ Pix</button>
                <button class="btn-pagamento" data-tipo="cartao">💳 Cartão</button>
                <button class="btn-pagamento" data-tipo="nota">🧾 Nota</button>
            </div>
        `;
        document.body.appendChild(modal);

        modal.querySelectorAll(".btn-pagamento").forEach(btn => {
            btn.addEventListener("click", () => {
                const tipo = btn.getAttribute("data-tipo");
                modal.remove();
                resolve(tipo);
            });
        });
    });
}

const modalProdutos = document.getElementById("modalProdutos");
const abrirModalProdutosBtn = document.getElementById("abrirModalProdutosBtn");
const fecharModalProdutosBtn = document.getElementById("fecharModalProdutosBtn");

const listaProdutosDiv = document.getElementById("listaProdutos");
const produtoIdForm = document.getElementById("produtoIdForm");
const nomeProdutoInput = document.getElementById("nomeProduto");
const precoProdutoInput = document.getElementById("precoProduto");
const tituloProdutoForm = document.getElementById("tituloProdutoForm");

abrirModalProdutosBtn.onclick = async () => {
    modalProdutos.style.display = "flex";
    await carregarProdutosGerenciador();
    setTimeout(() => nomeProdutoInput?.focus(), 50);
};

fecharModalProdutosBtn.onclick = () => {
    modalProdutos.style.display = "none";
    limparFormularioProduto();
};

function limparFormularioProduto() {
    produtoIdForm.value = "";
    nomeProdutoInput.value = "";
    precoProdutoInput.value = "";
    tituloProdutoForm.innerText = "Novo Produto";
}

async function carregarProdutosGerenciador() {
    try {
        const res = await fetch("http://localhost:3000/api/produtos");
        const lista = await res.json();
        produtos = Array.isArray(lista) ? lista : [];

        listaProdutosDiv.innerHTML = produtos.map(p => `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <span>${p.nome} - R$${Number(p.preco).toFixed(2)}</span>
                <button type="button" onclick="prepararEdicaoProduto(${p.id})">Editar</button>
            </div>
        `).join("");

        produtoSelect.innerHTML = produtos
            .map(p => `<option value="${p.nome}">${p.nome} - R$${p.preco}</option>`)
            .join("");

    } catch (err) {
        console.error("Erro ao carregar produtos (gerenciador):", err);
        mostrarNotificacao("Erro ao carregar produtos", "error");
    }
}

window.prepararEdicaoProduto = (id) => {
    const p = produtos.find(x => x.id === id);
    if (!p) return;

    produtoIdForm.value = p.id;
    nomeProdutoInput.value = p.nome;
    precoProdutoInput.value = p.preco;
    tituloProdutoForm.innerText = "Editar Produto";
    setTimeout(() => nomeProdutoInput?.focus(), 50);
};

document.getElementById("salvarProdutoBtn").onclick = async () => {
    const id = produtoIdForm.value;
    const nome = nomeProdutoInput.value.trim();
    const preco = precoProdutoInput.value;

    if (!nome || preco === "") return mostrarNotificacao("Preencha todos os campos", "error");

    try {
        let resp;
        let data;

        if (!id) {
            resp = await fetch("http://localhost:3000/api/produto", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ nome, preco })
            });
            data = await resp.json();
            if (!resp.ok) return mostrarNotificacao(data.msg || "Erro ao criar produto", "error");
            mostrarNotificacao(data.msg || "Produto criado!");
        } else {
            resp = await fetch("http://localhost:3000/api/editarProduto", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: Number(id), nome, preco: Number(preco) })
            });
            data = await resp.json();
            if (!resp.ok) return mostrarNotificacao(data.msg || "Erro ao editar produto", "error");
            mostrarNotificacao(data.msg || "Produto atualizado!");
        }

        limparFormularioProduto();
        await carregarProdutosGerenciador();
        await carregarProdutos();

    } catch (err) {
        console.error("Erro ao salvar/editar produto:", err);
        mostrarNotificacao("Erro ao salvar produto", "error");
    }
};

window.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initAtalhos();
    initFiltros();
    carregarProdutos();
    carregarPedidos();

    const obs = new MutationObserver(() => melhorarTabela());
    obs.observe(pedidosTableBody, { childList: true, subtree: true });

    setInterval(() => {
        document.querySelectorAll("#pedidosTable tbody tr").forEach(tr => {
            const tdDataHora = tr.children[5];
            if (!tdDataHora) return;
            const tempo = tdDataHora.querySelector(".tempo");
            if (tempo) tempo.remove();
            ensureTempo(tdDataHora);
        });
    }, 60000);
});
