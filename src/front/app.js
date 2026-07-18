
const produtoSelect = document.getElementById("produtoSelect");
const pedidoForm = document.getElementById("pedidoForm");
const pedidosTableBody = document.querySelector("#pedidosTable tbody");
const pedidoItensList = document.getElementById("pedidoItensList");

let produtos = [];
let pedidoItens = [];


function mostrarNotificacao(msg, tipo = "success") {
    const notif = document.createElement("div");
    notif.textContent = msg;
    notif.style.position = "fixed";
    notif.style.top = "20px";
    notif.style.right = "20px";
    notif.style.padding = "10px 20px";
    notif.style.backgroundColor = tipo === "error" ? "#ef4444" : "#4CAF50";
    notif.style.color = "#fff";
    notif.style.borderRadius = "8px";
    notif.style.zIndex = "9999";
    notif.style.boxShadow = "0 4px 10px rgba(0,0,0,0.3)";
    document.body.appendChild(notif);
    setTimeout(() => notif.remove(), 2500);
}



// Carregar produtos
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

// Adicionar produto ao pedido
document.getElementById("adicionarProdutoBtn").addEventListener("click", () => {
    const produtoNome = produtoSelect.value;
    const quantidade = Number(document.getElementById("quantidade").value);
    const produtoObj = produtos.find(p => p.nome === produtoNome);
    if (!produtoObj || quantidade <= 0) return mostrarNotificacao("Produto ou quantidade inválida");

    pedidoItens.push({
        descricao: produtoObj.nome,
        quantidade,
        precoUnitario: produtoObj.preco,
        produtoId: produtoObj.id
    });

    pedidoItensList.innerHTML = pedidoItens
        .map(i => `${i.descricao} x${i.quantidade} - R$${i.precoUnitario * i.quantidade}`)
        .join("<br>");
});

// Criar pedido
pedidoForm.addEventListener("submit", async e => {
    e.preventDefault();
    const clienteNome = document.getElementById("clienteNome").value;
    if (!clienteNome || pedidoItens.length === 0) return mostrarNotificacao("Preencha o cliente e adicione produtos");

    const body = { clienteNome, itens: pedidoItens };

    try {
        const res = await fetch("http://localhost:3000/api/pedido", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });

        const data = await res.json();

        if (!res.ok) {
            return mostrarNotificacao(data.msg);
        }

        pedidoItens = [];
        pedidoItensList.innerHTML = "";
        pedidoForm.reset();
        carregarPedidos();
    } catch (err) {
        console.error("Erro ao criar pedido:", err);
    }
});

// Tornar abrirModalEditar global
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

    let btnSalvarAlteracoes = document.getElementById("salvarAlteracoesBtn");
    if (!btnSalvarAlteracoes) {
        btnSalvarAlteracoes = document.createElement("button");
        btnSalvarAlteracoes.id = "salvarAlteracoesBtn";
        btnSalvarAlteracoes.textContent = "Salvar Alterações";
        btnSalvarAlteracoes.className = "btn-pagamento";
        document.querySelector(".modal-botoes").appendChild(btnSalvarAlteracoes);
    }

    btnAdicionar.onclick = async () => {
        const produtoId = produtoSelect.value;
        const quantidade = Number(document.getElementById("quantidadeEditar").value);
        if (!produtoId || quantidade <= 0) return mostrarNotificacao("Produto ou quantidade inválida");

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

// Carregar pedidos
async function carregarPedidos() {
    try {
        const res = await fetch("http://localhost:3000/api/pedidos");
        const pedidos = await res.json();

        if (!Array.isArray(pedidos)) {
            console.error("Resposta inesperada:", pedidos);
            return;
        }

        // Filtrar apenas pedidos do dia atual
        const hoje = new Date();
        const pedidosHoje = pedidos.filter(p => {
            const dataPedido = new Date(p.data);
            return dataPedido.getDate() === hoje.getDate() &&
                dataPedido.getMonth() === hoje.getMonth() &&
                dataPedido.getFullYear() === hoje.getFullYear();
        });

        pedidosTableBody.innerHTML = pedidosHoje.map(p => {
            const itens = p.itens || [];
            const pagamentos = p.pagamentos || [];
            const pago = pagamentos.reduce((soma, pg) => soma + Number(pg.valor), 0);
            const saldo = Math.max(0, (centavos(p.total) - centavos(pago)) / 100);
            const formas = pagamentos.length
                ? [...new Set(pagamentos.map(pg => pg.formaPagamento.toUpperCase()))].join(" + ")
                : (p.formaPagamento && p.formaPagamento.trim() !== "" ? p.formaPagamento.trim().toUpperCase() : "-");
            return `
                <tr>
                    <td>${p.id}</td>
                    <td>${p.Cliente.nome}</td>
                    <td>${itens.map(i => i.descricao + " x" + i.quantidade).join(", ")}</td>
                    <td>R$ ${p.total.toFixed(2)}</td>
                    <td>${p.status}${pago > 0 && saldo > 0 ? ` (falta ${moeda(saldo)})` : ""}</td>
                    <td>${new Date(p.data).toLocaleString()}</td>
                    <td>${formas}</td>
                    <td>
                        ${p.status === "em_preparo"
                            ? `<button onclick="mudarStatus(${p.id}, '${p.status}')">Concluir preparo</button>`
                            : p.status === "pago"
                                ? "Quitado"
                                : `<button onclick="abrirDivisaoPagamento(${p.id})">Receber / Dividir</button>`}
                    </td>
                    <td>
                        <button class="editar-btn" data-id="${p.id}" onclick="abrirModalEditar(${p.id})">Editar</button>
                    </td>
                </tr>
            `;
        }).join("");
    } catch (err) {
        console.error("Erro ao carregar pedidos:", err);
    }
}


// Inicialização
window.addEventListener("DOMContentLoaded", () => {
    carregarProdutos();
    carregarPedidos();
});

async function mudarStatus(pedidoId, statusAtual) {
    let novoStatus;

    if (statusAtual === "em_preparo") {
        novoStatus = "concluido";
    } else if (statusAtual === "concluido") {
        abrirDivisaoPagamento(pedidoId);
        return;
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

const moeda = valor => Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const centavos = valor => Math.round(Number(valor || 0) * 100);

window.abrirDivisaoPagamento = async function (pedidoId) {
    const resposta = await fetch(`http://localhost:3000/api/pedidos/${pedidoId}`);
    const pedido = await resposta.json();
    if (!resposta.ok) return mostrarNotificacao(pedido.msg || "Erro ao abrir conta", "error");

    document.getElementById("modalDivisaoPagamento")?.remove();
    const pagamentos = pedido.pagamentos || [];
    const pago = pagamentos.reduce((soma, p) => soma + Number(p.valor), 0);
    const saldo = Math.max(0, (centavos(pedido.total) - centavos(pago)) / 100);
    const itensEmAberto = (pedido.itens || []).filter(item => centavos(item.saldoPagamento) > 0);
    const ultimaFormaPagamento = pagamentos.length
        ? [...pagamentos].sort((a, b) => Number(a.id) - Number(b.id)).at(-1).formaPagamento
        : "dinheiro";
    const modal = document.createElement("div");
    modal.id = "modalDivisaoPagamento";
    modal.className = "modal-pagamento";
    modal.innerHTML = `
        <div class="modal-conteudo modal-divisao">
            <h3>Receber e dividir conta #${pedido.id}</h3>
            <div class="resumo-divisao">
                <span>Total <strong>${moeda(pedido.total)}</strong></span>
                <span>Recebido <strong>${moeda(pago)}</strong></span>
                <span>Falta <strong class="saldo-destaque">${moeda(saldo)}</strong></span>
            </div>

            <div class="atalhos-divisao">
                <label>Dividir o saldo entre
                    <input id="quantidadePessoas" type="number" min="2" value="2">
                    pessoas
                </label>
                <button type="button" id="dividirSaldoBtn">Calcular parcela</button>
            </div>

            <h4>Ou selecione produtos para esta pessoa</h4>
            <div class="produtos-divisao">
                ${itensEmAberto.length ? itensEmAberto.map(item => `
                    <label>
                        <input class="item-divisao" type="checkbox" data-id="${item.id}"
                            data-saldo="${Number(item.saldoPagamento)}"
                            data-descricao="${item.descricao}">
                        ${item.descricao} x${item.quantidade} — ${moeda(item.valorTotal)}
                        ${centavos(item.valorPago) > 0 ? `<strong>(resta ${moeda(item.saldoPagamento)})</strong>` : ""}
                    </label>
                `).join("") : "<p>Todos os produtos já foram quitados.</p>"}
            </div>
            <div class="atalhos-divisao">
                <label>Dividir os produtos selecionados entre
                    <input id="divisorProdutos" type="number" min="1" value="1"> pessoas
                </label>
                <small class="ajuda-divisao">Marque o produto e o valor será calculado automaticamente.</small>
            </div>

            <div class="campos-pagamento">
                <label>Valor recebido
                    <input id="valorPagamento" type="number" min="0.01" max="${saldo.toFixed(2)}" step="0.01" value="${saldo.toFixed(2)}">
                </label>
                <label>Identificação (opcional)
                    <input id="descricaoPagamento" type="text" placeholder="Ex.: Pessoa 1">
                </label>
                <label>Forma de pagamento
                    <select id="formaPagamentoDivisao">
                        <option value="dinheiro" ${ultimaFormaPagamento === "dinheiro" ? "selected" : ""}>Dinheiro</option>
                        <option value="pix" ${ultimaFormaPagamento === "pix" ? "selected" : ""}>PIX</option>
                        <option value="cartao" ${ultimaFormaPagamento === "cartao" ? "selected" : ""}>Cartão</option>
                        <option value="nota" ${ultimaFormaPagamento === "nota" ? "selected" : ""}>Nota</option>
                    </select>
                </label>
            </div>

            ${pagamentos.length ? `<h4>Pagamentos já registrados</h4><ul class="pagamentos-registrados">${pagamentos.map(p =>
                `<li>${p.descricao || "Pagamento"}: ${moeda(p.valor)} — ${p.formaPagamento.toUpperCase()}</li>`
            ).join("")}</ul>` : ""}
            <div class="modal-botoes">
                <button type="button" id="registrarParcialBtn">Registrar pagamento</button>
                <button type="button" id="fecharDivisaoBtn">Fechar</button>
            </div>
        </div>`;
    document.body.appendChild(modal);

    const valorInput = modal.querySelector("#valorPagamento");
    let alocacoesProdutos = null;
    const limparSelecaoProdutos = () => {
        alocacoesProdutos = null;
        modal.querySelectorAll(".item-divisao").forEach(item => { item.checked = false; });
    };
    modal.querySelector("#dividirSaldoBtn").onclick = () => {
        limparSelecaoProdutos();
        const pessoas = Math.max(2, Number(modal.querySelector("#quantidadePessoas").value));
        valorInput.value = (Math.ceil(centavos(saldo) / pessoas) / 100).toFixed(2);
        modal.querySelector("#descricaoPagamento").value = `1 de ${pessoas}`;
    };

    const recalcularProdutos = () => {
        const selecionados = [...modal.querySelectorAll(".item-divisao:checked")];
        if (!selecionados.length) {
            alocacoesProdutos = null;
            return;
        }
        const divisor = Math.max(1, Number(modal.querySelector("#divisorProdutos").value));
        alocacoesProdutos = selecionados.map(item => ({
            itemId: Number(item.dataset.id),
            valor: Math.ceil(centavos(item.dataset.saldo) / divisor) / 100
        }));
        const totalProdutos = alocacoesProdutos.reduce((soma, item) => soma + centavos(item.valor), 0);
        if (totalProdutos > centavos(saldo)) {
            alocacoesProdutos = null;
            return mostrarNotificacao("O valor dos produtos ultrapassa o saldo geral da conta", "error");
        }
        valorInput.value = (totalProdutos / 100).toFixed(2);
        modal.querySelector("#descricaoPagamento").value = selecionados.map(i => i.dataset.descricao).join(", ");
    };
    modal.querySelectorAll(".item-divisao").forEach(campo => {
        campo.addEventListener("change", recalcularProdutos);
    });
    modal.querySelector("#divisorProdutos").addEventListener("input", recalcularProdutos);
    valorInput.addEventListener("input", () => {
        if (alocacoesProdutos) {
            limparSelecaoProdutos();
            modal.querySelector("#descricaoPagamento").value = "";
        }
    });

    const itensParcialmentePagos = itensEmAberto.filter(item => centavos(item.valorPago) > 0);
    if (itensParcialmentePagos.length === 1) {
        const item = itensParcialmentePagos[0];
        const checkbox = modal.querySelector(`.item-divisao[data-id="${item.id}"]`);
        if (checkbox) checkbox.checked = true;
        recalcularProdutos();
    }

    modal.querySelector("#fecharDivisaoBtn").onclick = () => modal.remove();
    modal.querySelector("#registrarParcialBtn").onclick = async () => {
        const selecionados = [...modal.querySelectorAll(".item-divisao:checked")];
        if (selecionados.length && !alocacoesProdutos) {
            return mostrarNotificacao("Não foi possível calcular os produtos selecionados", "error");
        }
        const resp = await fetch(`http://localhost:3000/api/pedido/${pedidoId}/pagamento`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                valor: Number(valorInput.value),
                formaPagamento: modal.querySelector("#formaPagamentoDivisao").value,
                descricao: modal.querySelector("#descricaoPagamento").value,
                itens: alocacoesProdutos || []
            })
        });
        const resultado = await resp.json();
        if (!resp.ok) return mostrarNotificacao(resultado.msg || "Erro ao registrar pagamento", "error");
        mostrarNotificacao(resultado.msg);
        await carregarPedidos();
        if (resultado.quitado) modal.remove();
        else abrirDivisaoPagamento(pedidoId);
    };
};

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

document.getElementById('irCaixaBtn').addEventListener('click', () => {
    window.location.href = 'caixa.html';
});

const modalProdutos = document.getElementById("modalProdutos");
const abrirModalProdutosBtn = document.getElementById("abrirModalProdutosBtn");
const fecharModalProdutosBtn = document.getElementById("fecharModalProdutosBtn");

const listaProdutosDiv = document.getElementById("listaProdutos");
const produtoIdForm = document.getElementById("produtoIdForm");
const nomeProdutoInput = document.getElementById("nomeProduto");
const precoProdutoInput = document.getElementById("precoProduto");
const tituloProdutoForm = document.getElementById("tituloProdutoForm");

// abrir modal
abrirModalProdutosBtn.onclick = async () => {
    modalProdutos.style.display = "flex";
    await carregarProdutosGerenciador();
    setTimeout(() => nomeProdutoInput?.focus(), 50);
};

// fechar modal
fecharModalProdutosBtn.onclick = () => {
    modalProdutos.style.display = "none";
    limparFormularioProduto();
};

// limpar form (volta para modo "Novo")
function limparFormularioProduto() {
    produtoIdForm.value = "";
    nomeProdutoInput.value = "";
    precoProdutoInput.value = "";
    tituloProdutoForm.innerText = "Novo Produto";
}

// montar lista de produtos dentro do modal (com botão editar)
async function carregarProdutosGerenciador() {
    try {
        const res = await fetch("http://localhost:3000/api/produtos");
        const lista = await res.json();

        // mantém seu array global produtos atualizado também
        produtos = Array.isArray(lista) ? lista : [];

        listaProdutosDiv.innerHTML = produtos.map(p => `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <span>${p.nome} - R$${Number(p.preco).toFixed(2)}</span>
                <button type="button" onclick="prepararEdicaoProduto(${p.id})">Editar</button>
            </div>
        `).join("");

        // atualiza o select do pedido também
        produtoSelect.innerHTML = produtos
            .map(p => `<option value="${p.nome}">${p.nome} - R$${p.preco}</option>`)
            .join("");

    } catch (err) {
        console.error("Erro ao carregar produtos (gerenciador):", err);
        mostrarNotificacao("Erro ao carregar produtos", "error");
    }
}

// deixar função global para o onclick do botão Editar
window.prepararEdicaoProduto = (id) => {
    const p = produtos.find(x => x.id === id);
    if (!p) return;

    produtoIdForm.value = p.id;
    nomeProdutoInput.value = p.nome;
    precoProdutoInput.value = p.preco;
    tituloProdutoForm.innerText = "Editar Produto";
    setTimeout(() => nomeProdutoInput?.focus(), 50);
};

// salvar (criar ou editar)
document.getElementById("salvarProdutoBtn").onclick = async () => {
    const id = produtoIdForm.value;
    const nome = nomeProdutoInput.value.trim();
    const preco = precoProdutoInput.value;

    if (!nome || preco === "") return mostrarNotificacao("Preencha todos os campos", "error");

    try {
        let resp;
        let data;

        if (!id) {
            // CRIAR
            resp = await fetch("http://localhost:3000/api/produto", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ nome, preco })
            });
            data = await resp.json();

            if (!resp.ok) return mostrarNotificacao(data.msg || "Erro ao criar produto", "error");

            mostrarNotificacao(data.msg || "Produto criado!");
        } else {
            // EDITAR (usa sua rota /api/editarProduto)
            resp = await fetch("http://localhost:3000/api/editarProduto", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: Number(id), nome, preco: Number(preco) })
            });
            data = await resp.json();

            if (!resp.ok) return mostrarNotificacao(data.msg || "Erro ao editar produto", "error");

            mostrarNotificacao(data.msg || "Produto atualizado!");
        }

        // recarrega lista + select e limpa form
        limparFormularioProduto();
        await carregarProdutosGerenciador();
        await carregarProdutos(); // mantém sua função original também, caso use em outros pontos

    } catch (err) {
        console.error("Erro ao salvar/editar produto:", err);
        mostrarNotificacao("Erro ao salvar produto", "error");
    }
};


