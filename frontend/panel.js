const BASE_URL = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ? "http://localhost:3000"
    : window.location.origin;
const API_URL = `${BASE_URL}/api`;

const token = sessionStorage.getItem("token");
let usuario = {};

try {
    usuario = JSON.parse(sessionStorage.getItem("usuario") || "{}");
} catch (e) {
    usuario = {};
}

if (!token) {
    window.location.href = "index.html";
}

document.addEventListener("DOMContentLoaded", () => {
    const nombreReal = usuario.nombre || usuario.name || "Usuario";
    const apellidoReal = usuario.apellido || usuario.lastname || "";
    const nombreCompleto = `${nombreReal} ${apellidoReal}`.trim();

    const userNameHeader = document.getElementById("userNameHeader");
    const avatarLetter = document.getElementById("avatarLetter");
    const welcomeName = document.getElementById("welcomeName");

    if (userNameHeader) userNameHeader.textContent = nombreCompleto;
    if (welcomeName) welcomeName.textContent = `¡Hola, ${nombreReal}!`;
    if (avatarLetter) avatarLetter.textContent = nombreReal.charAt(0).toUpperCase();

    const navItems = document.querySelectorAll(".nav-menu .nav-item");
    const sections = document.querySelectorAll(".panel-section");
    const sectionTitle = document.getElementById("sectionTitle");

    const titulos = {
        "sec-inicio": "Inicio",
        "sec-actividades": "Actividades disponibles",
        "sec-documentos": "Biblioteca de Documentos PDF",
        "sec-inscripciones": "Mis inscripciones",
        "sec-perfil": "Mi perfil"
    };

    navItems.forEach(item => {
        item.addEventListener("click", (e) => {
            e.preventDefault();
            const targetSection = item.getAttribute("data-section");

            if (!targetSection) return;

            navItems.forEach(i => i.classList.remove("active"));
            item.classList.add("active");

            sections.forEach(sec => {
                if (sec.id === targetSection) {
                    sec.classList.add("active");
                    sec.style.display = "block";
                } else {
                    sec.classList.remove("active");
                    sec.style.display = "none";
                }
            });

            if (sectionTitle && titulos[targetSection]) {
                sectionTitle.textContent = titulos[targetSection];
            }

            cargarSeccion(targetSection);
        });
    });

    document.getElementById("logoutBtn")?.addEventListener("click", () => {
        if (chatIntervalo) clearInterval(chatIntervalo);
        sessionStorage.clear();
        window.location.href = "index.html";
    });

    document.getElementById("profileForm")?.addEventListener("submit", actualizarPerfil);
    document.getElementById("formInscripcionPago")?.addEventListener("submit", procesarEnvioInscripcion);
    document.getElementById("formChatUsuario")?.addEventListener("submit", enviarMensajeChatbot);

    cargarResumenInicio();
});

window.irASection = (seccionId) => {
    const link = document.querySelector(`.nav-item[data-section="${seccionId}"]`);
    if (link) link.click();
};

async function cargarResumenInicio() {
    cargarActividades();
    cargarDocumentos();
    cargarMisInscripciones();
}

function cargarSeccion(seccionId) {
    if (seccionId === "sec-actividades") cargarActividades();
    if (seccionId === "sec-documentos") cargarDocumentos();
    if (seccionId === "sec-inscripciones") cargarMisInscripciones();
    if (seccionId === "sec-perfil") cargarDatosPerfil();
}

function cargarDatosPerfil() {
    document.getElementById("profileNombre").value = usuario.nombre || "";
    document.getElementById("profileApellido").value = usuario.apellido || "";
    document.getElementById("profileCorreo").value = usuario.correo || "";
    document.getElementById("profileNameDisplay").textContent = `${usuario.nombre || ''} ${usuario.apellido || ''}`;
    document.getElementById("profileAvatarLarge").textContent = (usuario.nombre || "U").charAt(0).toUpperCase();

    const tipoSelect = document.getElementById("profileTipoUsuario");
    const tipoBadge = document.getElementById("profileTipoBadge");
    if (tipoSelect) tipoSelect.value = usuario.tipo_usuario || "estudiante";
    if (tipoBadge) tipoBadge.textContent = (usuario.tipo_usuario || "USUARIO").toUpperCase();

    const divInput = document.getElementById("profileDivision");
    const carInput = document.getElementById("profileCarrera");
    if (divInput) divInput.value = usuario.division || "";
    if (carInput) carInput.value = usuario.carrera || "";

    const img = document.getElementById("profilePhotoImg");
    const fallback = document.getElementById("profileAvatarLarge");
    if (usuario.foto_perfil && img && fallback) {
        img.src = `${BASE_URL}${usuario.foto_perfil}`;
        img.style.display = "block";
        fallback.style.display = "none";
    } else if (img && fallback) {
        img.style.display = "none";
        fallback.style.display = "flex";
    }

    toggleCamposAcademicosPerfil();
}

window.toggleCamposAcademicosPerfil = () => {
    const tipo = document.getElementById("profileTipoUsuario")?.value;
    const box = document.getElementById("boxDatosAcademicos");
    if (box) {
        box.style.display = (tipo === "estudiante") ? "block" : "none";
    }
};

window.previsualizarFotoPerfil = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const img = document.getElementById("profilePhotoImg");
    const fallback = document.getElementById("profileAvatarLarge");
    if (img && fallback) {
        img.src = URL.createObjectURL(file);
        img.style.display = "block";
        fallback.style.display = "none";
    }
};

function tieneAccesoAlRecurso(item, correoActual) {
    if (!item.dirigido_a || item.dirigido_a === "todos") return true;
    if (!correoActual || !item.usuarios_especificos) return false;

    const listaCorreos = item.usuarios_especificos
        .split(",")
        .map(c => c.trim().toLowerCase());

    return listaCorreos.includes(correoActual.trim().toLowerCase());
}

// ==========================================
// 1. ACTIVIDADES DISPONIBLES
// ==========================================
async function cargarActividades() {
    const list = document.getElementById("activitiesList");
    const count = document.getElementById("activitiesCount");
    const correoUsuario = usuario.correo || "";

    try {
        const url = `${API_URL}/publicaciones?estado=publicado&correo_usuario=${encodeURIComponent(correoUsuario)}`;
        const res = await fetch(url, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const rawData = await res.json();

        const data = Array.isArray(rawData)
            ? rawData.filter(act => tieneAccesoAlRecurso(act, correoUsuario))
            : [];

        if (count) count.textContent = data.length;
        if (!list) return;

        if (data.length === 0) {
            list.innerHTML = `<p class="stat-label">No hay actividades disponibles para ti en este momento.</p>`;
            return;
        }

        list.innerHTML = data.map((act) => {
            let flyerUrl = "";
            if (act.archivos && Array.isArray(act.archivos) && act.archivos[0] && act.archivos[0].ruta_archivo) {
                flyerUrl = `${BASE_URL}${act.archivos[0].ruta_archivo}`;
            }

            const costo = parseFloat(act.costo || 0);
            const tituloEscapado = (act.titulo || "").replace(/'/g, "\\'");

            return `
                <div class="stat-card" style="flex-direction: column; align-items: flex-start; padding: 20px;">
                    ${flyerUrl ? `<img src="${flyerUrl}" alt="Flyer" style="max-width:100%; border-radius:8px; margin-bottom:12px;">` : ''}
                    <span class="profile-badge" style="margin-bottom: 8px;">${(act.tipo || 'TALLER').toUpperCase()}</span>
                    <h3 style="color: var(--navy); font-size: 18px; margin-bottom: 6px;">${act.titulo}</h3>
                    <p style="font-size: 13px; color: var(--muted); margin-bottom: 12px;">${act.descripcion || ''}</p>
                    <p style="font-size: 14px; margin-bottom: 14px;"><strong>Costo:</strong> $${costo.toFixed(2)} MXN</p>
                    <button class="btn-primary" style="width: 100%;" 
                        onclick="prepararInscripcion(${act.id_publicacion}, '${tituloEscapado}', ${costo})">
                        Inscribirme
                    </button>
                </div>
            `;
        }).join("");
    } catch (err) {
        console.error("Error al cargar actividades:", err);
        if (list) list.innerHTML = `<p style="color:red;">Error al cargar las actividades.</p>`;
    }
}

// ==========================================
// 2. MODAL DE INSCRIPCIÓN Y PAGO
// ==========================================
window.prepararInscripcion = (id, titulo, costo) => {
    const modal = document.getElementById("modalInscripcion");
    const inputId = document.getElementById("inscripcionIdPublicacion");
    const inputUsuario = document.getElementById("inscNombreUsuario");
    const inputCurso = document.getElementById("inscNombreCurso");
    const inputMonto = document.getElementById("inscMonto");

    if (!modal) return;

    const nombreCompleto = `${usuario.nombre || ''} ${usuario.apellido || ''}`.trim() || "Usuario";

    if (inputId) inputId.value = id;
    if (inputUsuario) inputUsuario.value = nombreCompleto;
    if (inputCurso) inputCurso.value = decodeURIComponent(titulo);
    if (inputMonto) inputMonto.value = costo;

    document.getElementById("inscMetodo").value = "Transferencia";
    evaluarMetodoPago();

    modal.style.display = "flex";
};

window.evaluarMetodoPago = () => {
    const metodo = document.getElementById("inscMetodo").value;
    const inputComprobante = document.getElementById("inscComprobante");
    const helpEfectivo = document.getElementById("textHelpEfectivo");

    if (metodo === "Efectivo") {
        inputComprobante.value = "";
        inputComprobante.required = false;
        inputComprobante.style.display = "none";
        helpEfectivo.style.display = "block";
    } else {
        inputComprobante.required = true;
        inputComprobante.style.display = "block";
        helpEfectivo.style.display = "none";
    }
};

window.cerrarModalInscripcion = () => {
    const modal = document.getElementById("modalInscripcion");
    const form = document.getElementById("formInscripcionPago");
    if (form) form.reset();
    if (modal) modal.style.display = "none";
};

async function procesarEnvioInscripcion(e) {
    e.preventDefault();
    const form = document.getElementById("formInscripcionPago");
    const formData = new FormData(form);

    try {
        const res = await fetch(`${API_URL}/inscripciones`, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${token}`
            },
            body: formData
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.mensaje || "Error al registrar la inscripción");

        alert("¡Solicitud registrada correctamente! El administrador revisará tu inscripción.");
        cerrarModalInscripcion();
        irASection("sec-inscripciones");
    } catch (err) {
        alert("Error: " + err.message);
    }
}

// ==========================================
// 3. DOCUMENTOS PDF
// ==========================================
async function cargarDocumentos() {
    const list = document.getElementById("documentsList");
    const count = document.getElementById("documentsCount");
    const correoUsuario = usuario.correo || "";

    try {
        const url = `${API_URL}/documentos?correo_usuario=${encodeURIComponent(correoUsuario)}`;
        const res = await fetch(url, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const rawData = await res.json();

        const data = Array.isArray(rawData)
            ? rawData.filter(doc => tieneAccesoAlRecurso(doc, correoUsuario))
            : [];

        if (count) count.textContent = data.length;
        if (!list) return;

        if (data.length === 0) {
            list.innerHTML = `<p class="stat-label">No tienes documentos PDF asignados para descargar.</p>`;
            return;
        }

        list.innerHTML = data.map(doc => `
            <div class="stat-card" style="justify-content: space-between; width: 100%;">
                <div style="display:flex; align-items:center; gap: 12px;">
                    <span class="stat-icon">📄</span>
                    <div>
                        <h4 style="color: var(--navy);">${doc.titulo}</h4>
                        <p class="stat-label">${doc.categoria || 'Documento Oficial'}</p>
                    </div>
                </div>
                <a href="${BASE_URL}${doc.ruta_archivo}" target="_blank" class="btn-primary" style="text-decoration:none; font-size:12px; padding: 8px 14px;">Descargar PDF</a>
            </div>
        `).join("");
    } catch (err) {
        if (list) list.innerHTML = `<p style="color:red;">Error al cargar documentos.</p>`;
    }
}

// ==========================================
// 4. MIS INSCRIPCIONES Y PERFIL
// ==========================================
async function cargarMisInscripciones() {
    const list = document.getElementById("myInscriptionsList");
    const count = document.getElementById("inscriptionsCount");

    try {
        const res = await fetch(`${API_URL}/mis-inscripciones`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const data = await res.json();

        if (count) count.textContent = Array.isArray(data) ? data.length : 0;
        if (!list) return;

        if (!Array.isArray(data) || data.length === 0) {
            list.innerHTML = `<p class="stat-label">Aún no estás inscrito en ninguna actividad.</p>`;
            return;
        }

        list.innerHTML = data.map(i => `
            <div class="stat-card" style="justify-content: space-between; width: 100%;">
                <div>
                    <h4 style="color: var(--navy);">${i.titulo}</h4>
                    <p class="stat-label">Inscrito el: ${new Date(i.fecha_inscripcion).toLocaleDateString()}</p>
                </div>
                <span class="profile-badge">${(i.estado || 'en_revision').toUpperCase()}</span>
            </div>
        `).join("");
    } catch (err) {
        if (list) list.innerHTML = `<p style="color:red;">Error al obtener inscripciones.</p>`;
    }
}

async function actualizarPerfil(e) {
    e.preventDefault();
    const formData = new FormData();
    formData.append("nombre", document.getElementById("profileNombre").value.trim());
    formData.append("apellido", document.getElementById("profileApellido").value.trim());
    formData.append("tipo_usuario", document.getElementById("profileTipoUsuario").value);
    formData.append("division", document.getElementById("profileDivision")?.value || "");
    formData.append("carrera", document.getElementById("profileCarrera")?.value.trim() || "");

    const fotoInput = document.getElementById("profileFotoInput");
    if (fotoInput && fotoInput.files[0]) {
        formData.append("foto_perfil", fotoInput.files[0]);
    }

    try {
        const res = await fetch(`${API_URL}/perfil`, {
            method: "PUT",
            headers: {
                "Authorization": `Bearer ${token}`
            },
            body: formData
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.mensaje || "Error al actualizar perfil");

        alert("Perfil actualizado correctamente");
        usuario = { ...usuario, ...data.usuario };
        sessionStorage.setItem("usuario", JSON.stringify(usuario));
        location.reload();
    } catch (err) {
        alert(err.message);
    }
}

// ==========================================
// 5. CHATBOT AUTOMÁTICO Y ESCALAMIENTO A ADMIN
// ==========================================
let chatIntervalo = null;

window.toggleChatWidget = () => {
    const box = document.getElementById("chatBox");
    const btn = document.getElementById("btnToggleChat");
    if (!box || !btn) return;

    if (box.style.display === "none" || box.style.display === "") {
        box.style.display = "flex";
        btn.style.display = "none";
        cargarHistorialChat();
        if (chatIntervalo) clearInterval(chatIntervalo);
        chatIntervalo = setInterval(cargarHistorialChat, 4000);
    } else {
        box.style.display = "none";
        btn.style.display = "flex";
        if (chatIntervalo) {
            clearInterval(chatIntervalo);
            chatIntervalo = null;
        }
    }
};

async function cargarHistorialChat() {
    try {
        const res = await fetch(`${API_URL}/chat/mi-sesion`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        if (!res.ok) return;

        const { sesion, mensajes } = await res.json();
        const badge = document.getElementById("chatEstadoBadge");

        if (badge && sesion) {
            if (sesion.estado === "pendiente_admin") {
                badge.textContent = "🟠 Esperando a un Administrador...";
                badge.style.color = "#fde047";
            } else if (sesion.estado === "en_atencion_admin") {
                badge.textContent = "🟢 Atendido por Administrador";
                badge.style.color = "#86efac";
            } else {
                badge.textContent = "● Asistente Automático";
                badge.style.color = "#93c5fd";
            }
        }

        const container = document.getElementById("chatMensajesContainer");
        if (!container || !Array.isArray(mensajes)) return;

        container.innerHTML = mensajes.map(m => {
            const esUsuario = m.remitente === "usuario";
            const bg = esUsuario ? "#17386d" : (m.remitente === "admin" ? "#059669" : "#e2e8f0");
            const color = (esUsuario || m.remitente === "admin") ? "#ffffff" : "#1e293b";
            const align = esUsuario ? "flex-end" : "flex-start";
            const etiqueta = m.remitente === "admin" ? "Administrador" : (m.remitente === "bot" ? "Bot UTEQ" : "Tú");

            return `
                <div style="align-self: ${align}; max-width: 82%; background: ${bg}; color: ${color}; padding: 8px 12px; border-radius: 10px; font-size: 13px; line-height: 1.4;">
                    <div style="font-size: 10px; opacity: 0.85; margin-bottom: 2px; font-weight: 700;">${etiqueta}</div>
                    <div>${m.mensaje}</div>
                </div>
            `;
        }).join("");

        container.scrollTop = container.scrollHeight;
    } catch (e) {
        console.error("Error al sincronizar chat:", e);
    }
}

async function enviarMensajeChatbot(e) {
    e.preventDefault();
    const input = document.getElementById("inputChatUsuario");
    if (!input) return;

    const texto = input.value.trim();
    if (!texto) return;

    input.value = "";
    try {
        await fetch(`${API_URL}/chat/enviar`, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${token}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ mensaje: texto })
        });
        await cargarHistorialChat();
    } catch (err) {
        console.error("Error al enviar mensaje al chatbot:", err);
    }
}