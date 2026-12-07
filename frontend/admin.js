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

const rolUsuario = String(usuario.rol || "").toLowerCase();
if (!token || rolUsuario !== "admin") {
    alert("Acceso denegado. Debes iniciar sesión como administrador.");
    window.location.href = "index.html";
}

let listaActividadesCache = [];
let listaUsuariosSistema = [];
let usuariosSeleccionadosAct = [];
let usuariosSeleccionadosDoc = [];

let sesionActivaAdmin = null;
let intervaloChatsAdmin = null;

document.addEventListener("DOMContentLoaded", () => {
    const nombreReal = usuario.nombre || "Admin";
    const apellidoReal = usuario.apellido || "";
    const nombreCompleto = `${nombreReal} ${apellidoReal}`.trim();

    const userNameHeader = document.getElementById("userNameHeader");
    const avatarLetter = document.getElementById("avatarLetter");

    if (userNameHeader) userNameHeader.textContent = nombreCompleto;
    if (avatarLetter) avatarLetter.textContent = nombreReal.charAt(0).toUpperCase();

    const navItems = document.querySelectorAll(".nav-menu .nav-item");
    const sections = document.querySelectorAll(".admin-section");
    const sectionTitle = document.getElementById("sectionTitle");

    const titulos = {
        "sec-actividades": "Gestión de Actividades y Avisos",
        "sec-documentos": "Biblioteca de Documentos PDF",
        "sec-inscripciones": "Revisión de Inscripciones y Pagos",
        "sec-usuarios": "Usuarios del Sistema",
        "sec-chats": "Atención de Soporte y Chats"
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

            if (targetSection === "sec-chats") {
                iniciarPollingChatsAdmin();
            } else {
                detenerPollingChatsAdmin();
            }

            cargarDatosSeccion(targetSection);
        });
    });

    document.getElementById("logoutBtn")?.addEventListener("click", () => {
        detenerPollingChatsAdmin();
        sessionStorage.clear();
        window.location.href = "index.html";
    });

    document.getElementById("formActividad")?.addEventListener("submit", guardarActividad);
    document.getElementById("formDocumento")?.addEventListener("submit", guardarDocumento);
    document.getElementById("formRespuestaAdmin")?.addEventListener("submit", enviarRespuestaAdmin);

    cargarDatosSeccion("sec-actividades");
    obtenerListaUsuariosParaBusqueda();
});

function cargarDatosSeccion(seccion) {
    if (seccion === "sec-actividades") cargarActividades();
    if (seccion === "sec-documentos") cargarDocumentos();
    if (seccion === "sec-inscripciones") cargarInscripciones();
    if (seccion === "sec-usuarios") cargarUsuarios();
    if (seccion === "sec-chats") cargarListaChatsAdmin();
}

// ==========================================
// BUSCADOR DINÁMICO DE USUARIOS
// ==========================================
async function obtenerListaUsuariosParaBusqueda() {
    try {
        const res = await fetch(`${API_URL}/usuarios`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        if (res.ok) {
            listaUsuariosSistema = await res.json();
        }
    } catch (e) {
        console.error("Error al cargar la lista de usuarios para búsqueda", e);
    }
}

window.toggleBuscadorUsuarios = (prefix) => {
    const tipo = document.getElementById(`${prefix}DirigidoTipo`).value;
    const contenedor = document.getElementById(`${prefix}ContenedorEspecifico`);
    contenedor.style.display = (tipo === 'especifico') ? 'block' : 'none';
};

window.buscarUsuariosDinamico = (texto, prefix) => {
    const resContainer = document.getElementById(`${prefix}ResultadosBusqueda`);
    if (!texto.trim()) {
        resContainer.style.display = 'none';
        return;
    }

    const filtro = texto.toLowerCase();
    const coincidencias = listaUsuariosSistema.filter(u => 
        (u.nombre && u.nombre.toLowerCase().includes(filtro)) ||
        (u.apellido && u.apellido.toLowerCase().includes(filtro)) ||
        (u.correo && u.correo.toLowerCase().includes(filtro))
    );

    if (coincidencias.length === 0) {
        resContainer.innerHTML = `<div class="dropdown-item" style="color:#94a3b8">Sin coincidencias</div>`;
    } else {
        resContainer.innerHTML = coincidencias.map(u => `
            <div class="dropdown-item" onclick="seleccionarUsuarioDirecto('${u.correo}', '${u.nombre} ${u.apellido}', '${prefix}')">
                <strong>${u.nombre} ${u.apellido}</strong> (${u.correo})
            </div>
        `).join("");
    }
    resContainer.style.display = 'block';
};

window.seleccionarUsuarioDirecto = (correo, nombreCompleto, prefix) => {
    const lista = (prefix === 'act') ? usuariosSeleccionadosAct : usuariosSeleccionadosDoc;
    
    if (!lista.some(u => u.correo === correo)) {
        lista.push({ correo, nombre: nombreCompleto });
    }

    document.getElementById(`${prefix}BuscarUsuario`).value = '';
    document.getElementById(`${prefix}ResultadosBusqueda`).style.display = 'none';
    renderizarEtiquetasUsuarios(prefix);
};

window.removerUsuarioSeleccionado = (correo, prefix) => {
    if (prefix === 'act') {
        usuariosSeleccionadosAct = usuariosSeleccionadosAct.filter(u => u.correo !== correo);
    } else {
        usuariosSeleccionadosDoc = usuariosSeleccionadosDoc.filter(u => u.correo !== correo);
    }
    renderizarEtiquetasUsuarios(prefix);
};

function renderizarEtiquetasUsuarios(prefix) {
    const contenedor = document.getElementById(`${prefix}UsuariosSeleccionados`);
    const lista = (prefix === 'act') ? usuariosSeleccionadosAct : usuariosSeleccionadosDoc;

    if (lista.length === 0) {
        contenedor.innerHTML = `<small style="color:#94a3b8;">No hay usuarios añadidos.</small>`;
        return;
    }

    contenedor.innerHTML = lista.map(u => `
        <span class="user-tag">
            ${u.correo}
            <span class="remove-tag" onclick="removerUsuarioSeleccionado('${u.correo}', '${prefix}')">&times;</span>
        </span>
    `).join("");
}

// ==========================================
// 1. ACTIVIDADES (CREAR, EDITAR Y ELIMINAR)
// ==========================================
async function cargarActividades() {
    const tbody = document.getElementById("actividadesTbody");
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="7">Cargando actividades...</td></tr>`;

    try {
        const res = await fetch(`${API_URL}/publicaciones?estado=todos`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.mensaje || "Error al obtener actividades");

        listaActividadesCache = Array.isArray(data) ? data : [];

        if (listaActividadesCache.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7">No hay actividades registradas.</td></tr>`;
            return;
        }

        tbody.innerHTML = listaActividadesCache.map(item => `
            <tr>
                <td>${item.id_publicacion}</td>
                <td>
                    <strong>${item.titulo}</strong><br>
                    <small style="color:#64748b;">
                        Destino: ${item.dirigido_a === 'especifico' ? 'Especifico (' + (item.usuarios_especificos || '') + ')' : 'TODOS'}
                    </small>
                </td>
                <td><span class="badge">${(item.tipo || '').toUpperCase()}</span></td>
                <td>${item.modalidad || 'N/A'}</td>
                <td>$${parseFloat(item.costo || 0).toFixed(2)} MXN</td>
                <td><span class="badge badge-${item.estado}">${item.estado}</span></td>
                <td style="display:flex; gap:6px;">
                    <button class="btn-sm btn-edit" style="background:#1d4ed8; color:#fff; border:none; padding:5px 10px; border-radius:6px; cursor:pointer;" onclick="editarActividad(${item.id_publicacion})">Editar</button>
                    <button class="btn-sm btn-delete" onclick="eliminarActividad(${item.id_publicacion})">Eliminar</button>
                </td>
            </tr>
        `).join("");
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="7" style="color:red;">${err.message}</td></tr>`;
    }
}

window.editarActividad = (id) => {
    const item = listaActividadesCache.find(a => a.id_publicacion === id);
    if (!item) return;

    document.getElementById("formActividad").reset();
    document.getElementById("actividadId").value = item.id_publicacion;
    document.getElementById("modalActividadTitulo").textContent = "Editar Actividad / Flyer";

    document.getElementById("actTitulo").value = item.titulo || "";
    document.getElementById("actTipo").value = item.tipo || "curso";
    document.getElementById("actModalidad").value = item.modalidad || "presencial";
    document.getElementById("actDescripcion").value = item.descripcion || "";
    document.getElementById("actCosto").value = item.costo || 0;
    document.getElementById("actEstado").value = item.estado || "publicado";
    document.getElementById("actInscripcion").checked = Boolean(item.requiere_inscripcion);
    document.getElementById("actPago").checked = Boolean(item.requiere_pago);

    const dirigidoTipo = item.dirigido_a === 'especifico' ? 'especifico' : 'todos';
    document.getElementById("actDirigidoTipo").value = dirigidoTipo;
    toggleBuscadorUsuarios('act');

    if (dirigidoTipo === 'especifico' && item.usuarios_especificos && item.usuarios_especificos !== 'todos') {
        usuariosSeleccionadosAct = item.usuarios_especificos.split(",").map(c => ({ correo: c.trim(), nombre: c.trim() }));
    } else {
        usuariosSeleccionadosAct = [];
    }
    renderizarEtiquetasUsuarios('act');

    document.getElementById("modalActividad").style.display = "flex";
};

async function guardarActividad(e) {
    e.preventDefault();
    const idEditando = document.getElementById("actividadId").value;

    const formData = new FormData();
    formData.append("titulo", document.getElementById("actTitulo").value);
    formData.append("tipo", document.getElementById("actTipo").value);
    formData.append("modalidad", document.getElementById("actModalidad").value);
    formData.append("descripcion", document.getElementById("actDescripcion").value);
    formData.append("costo", document.getElementById("actCosto").value);
    formData.append("estado", document.getElementById("actEstado").value);

    const tipoDirigido = document.getElementById("actDirigidoTipo").value;
    const correosAct = (tipoDirigido === 'especifico') ? usuariosSeleccionadosAct.map(u => u.correo).join(",") : "todos";

    formData.append("dirigido_a", tipoDirigido);
    formData.append("usuarios_especificos", correosAct);

    formData.append("requiere_inscripcion", document.getElementById("actInscripcion").checked);
    formData.append("requiere_pago", document.getElementById("actPago").checked);

    const fileInput = document.getElementById("actFlyer");
    if (fileInput && fileInput.files[0]) {
        formData.append("archivo", fileInput.files[0]);
    }

    const url = idEditando ? `${API_URL}/publicaciones/${idEditando}` : `${API_URL}/publicaciones`;
    const method = idEditando ? "PUT" : "POST";

    try {
        const res = await fetch(url, {
            method,
            headers: { "Authorization": `Bearer ${token}` },
            body: formData
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.mensaje || "No se pudo guardar");

        alert(idEditando ? "¡Actividad y flyer actualizados correctamente!" : "¡Actividad registrada correctamente!");
        cerrarModalActividad();
        cargarActividades();
    } catch (err) {
        alert("Error: " + err.message);
    }
}

async function eliminarActividad(id) {
    if (!confirm("¿Deseas eliminar esta actividad?")) return;
    try {
        const res = await fetch(`${API_URL}/publicaciones/${id}`, {
            method: "DELETE",
            headers: { "Authorization": `Bearer ${token}` }
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.mensaje || "Error al eliminar");

        alert("Actividad eliminada correctamente.");
        cargarActividades();
    } catch (err) {
        alert(err.message);
    }
}

// ==========================================
// 2. DOCUMENTOS PDF
// ==========================================
async function cargarDocumentos() {
    const tbody = document.getElementById("documentosTbody");
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="6">Cargando PDFs...</td></tr>`;

    try {
        const res = await fetch(`${API_URL}/documentos`);
        const data = await res.json();

        if (!Array.isArray(data) || data.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6">No hay documentos registrados.</td></tr>`;
            return;
        }

        tbody.innerHTML = data.map(doc => `
            <tr>
                <td>${doc.id_documento || doc.id}</td>
                <td><strong>${doc.titulo}</strong></td>
                <td>${doc.categoria || 'General'}</td>
                <td><span class="badge" style="background:#e0e7ff; color:#3730a3;">${doc.dirigido_a === 'especifico' ? 'Especifico' : 'TODOS'}</span></td>
                <td>${new Date(doc.fecha_creacion).toLocaleDateString()}</td>
                <td><a href="${BASE_URL}${doc.ruta_archivo}" target="_blank" class="btn-sm btn-edit" style="text-decoration:none;">Abrir PDF</a></td>
            </tr>
        `).join("");
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="6" style="color:red;">Error al cargar documentos.</td></tr>`;
    }
}

async function guardarDocumento(e) {
    e.preventDefault();
    const formData = new FormData();
    formData.append("titulo", document.getElementById("docTitulo").value);
    formData.append("categoria", document.getElementById("docCategoria").value);
    formData.append("descripcion", document.getElementById("docDescripcion")?.value || "");

    const tipoDirigidoDoc = document.getElementById("docDirigidoTipo").value;
    const correosDoc = (tipoDirigidoDoc === 'especifico') ? usuariosSeleccionadosDoc.map(u => u.correo).join(",") : "todos";

    formData.append("dirigido_a", tipoDirigidoDoc);
    formData.append("usuarios_especificos", correosDoc);

    const form = e.target;
    const fileInput = form.querySelector('input[type="file"]') || document.getElementById("docFile");

    if (!fileInput || !fileInput.files[0]) {
        alert("Por favor selecciona un archivo PDF.");
        return;
    }

    formData.append("documento", fileInput.files[0]);

    try {
        const res = await fetch(`${API_URL}/documentos`, {
            method: "POST",
            headers: { "Authorization": `Bearer ${token}` },
            body: formData
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.mensaje || "Error al subir documento");

        alert("¡Documento PDF publicado correctamente!");
        cerrarModalDocumento();
        cargarDocumentos();
    } catch (err) {
        alert("Error: " + err.message);
    }
}

// ==========================================
// 3. INSCRIPCIONES
// ==========================================
async function cargarInscripciones() {
    const tbody = document.getElementById("inscripcionesTbody");
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="7">Cargando solicitudes...</td></tr>`;

    try {
        const res = await fetch(`${API_URL}/admin/inscripciones`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const data = await res.json();

        if (!Array.isArray(data) || data.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7">No hay registros de inscripciones.</td></tr>`;
            return;
        }

        tbody.innerHTML = data.map(i => {
            const monto = parseFloat(i.monto || 0).toFixed(2);
            let comprobanteHTML = i.comprobante_url ? `<a href="${BASE_URL}${i.comprobante_url}" target="_blank" style="color:#1e3a8a; font-weight:700;">Ver comprobante</a>` : `<span style="color:#9ca3af;">Sin comprobante</span>`;

            return `
                <tr>
                    <td>#${i.id_inscripcion}</td>
                    <td><strong>${i.nombre || ''} ${i.apellido || ''}</strong><br><small style="color:#6b7280;">${i.correo || ''}</small></td>
                    <td>${i.actividad || 'Curso'}</td>
                    <td>$${monto} MXN</td>
                    <td>${comprobanteHTML}</td>
                    <td><span class="badge">${i.estado_inscripcion || 'en_revision'}</span></td>
                    <td>
                        <button onclick="cambiarEstadoInscripcion(${i.id_inscripcion}, 'inscrito')" style="background:#059669; color:white; border:none; padding:4px 8px; border-radius:4px; font-weight:bold; cursor:pointer;">✓ Validar</button>
                    </td>
                </tr>
            `;
        }).join("");
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="7" style="color:red;">Error al cargar solicitudes.</td></tr>`;
    }
}

window.cambiarEstadoInscripcion = async (id, nuevoEstado) => {
    try {
        const res = await fetch(`${API_URL}/admin/inscripciones/${id}/estado`, {
            method: "PUT",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
            body: JSON.stringify({ estado: nuevoEstado })
        });
        if (res.ok) {
            alert("Estado actualizado");
            cargarInscripciones();
        }
    } catch (e) {
        alert("Error al actualizar");
    }
};

// ==========================================
// 4. USUARIOS
// ==========================================
async function cargarUsuarios() {
    const tbody = document.getElementById("usuariosTbody");
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="6">Cargando usuarios...</td></tr>`;

    try {
        const res = await fetch(`${API_URL}/usuarios`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const data = await res.json();
        tbody.innerHTML = data.map(u => `
            <tr>
                <td>${u.id_usuario}</td>
                <td><strong>${u.nombre} ${u.apellido}</strong><br><small>${u.correo}</small></td>
                <td><span class="badge">${(u.rol || 'USUARIO').toUpperCase()}</span></td>
                <td>${u.division || 'N/A'} - ${u.carrera || ''}</td>
                <td>${u.fecha_registro ? new Date(u.fecha_registro).toLocaleDateString() : ''}</td>
                <td>${u.activo ? 'Activo' : 'Inactivo'}</td>
            </tr>
        `).join("");
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="6" style="color:red;">Error al cargar usuarios.</td></tr>`;
    }
}

// ==========================================
// 5. ATENCIÓN DE CHATS TRANSFERIDOS
// ==========================================
function iniciarPollingChatsAdmin() {
    detenerPollingChatsAdmin();
    intervaloChatsAdmin = setInterval(() => {
        cargarListaChatsAdmin();
        if (sesionActivaAdmin) {
            refrescarMensajesAdmin();
        }
    }, 4000);
}

function detenerPollingChatsAdmin() {
    if (intervaloChatsAdmin) {
        clearInterval(intervaloChatsAdmin);
        intervaloChatsAdmin = null;
    }
}

async function cargarListaChatsAdmin() {
    const contenedor = document.getElementById("listaChatsAdmin");
    if (!contenedor) return;

    try {
        const res = await fetch(`${API_URL}/admin/chats`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const chats = await res.json();

        if (!Array.isArray(chats) || chats.length === 0) {
            contenedor.innerHTML = `<p style="padding: 16px; color: #64748b;">No hay chats pendientes de atención.</p>`;
            return;
        }

        contenedor.innerHTML = chats.map(c => {
            const nombreEscapado = `${c.nombre} ${c.apellido}`.replace(/'/g, "\\'");
            return `
                <div onclick="abrirChatAdmin(${c.id_sesion}, '${nombreEscapado}')" 
                     style="padding: 12px; border-bottom: 1px solid #f1f5f9; cursor: pointer; background: ${sesionActivaAdmin === c.id_sesion ? '#eff6ff' : '#fff'};">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <strong>${c.nombre} ${c.apellido}</strong>
                        <span class="badge" style="background:${c.estado === 'pendiente_admin' ? '#fef3c7' : '#d1fae5'}; color:${c.estado === 'pendiente_admin' ? '#d97706' : '#059669'};">
                            ${c.estado === 'pendiente_admin' ? 'Pendiente' : 'En atención'}
                        </span>
                    </div>
                    <small style="color:#64748b; display:block;">${c.correo}</small>
                    <p style="font-size:12px; color:#334155; margin-top:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.ultimo_mensaje || ''}</p>
                </div>
            `;
        }).join("");
    } catch (e) {
        contenedor.innerHTML = `<p style="padding: 16px; color: red;">Error al cargar chats.</p>`;
    }
}

window.abrirChatAdmin = async (idSesion, nombreUsuario) => {
    sesionActivaAdmin = idSesion;
    document.getElementById("formRespuestaAdmin").style.display = "flex";
    document.getElementById("chatAdminHeader").innerHTML = `
        <span>Conversación con: ${nombreUsuario}</span>
        <button onclick="cerrarTicketChat(${idSesion})" style="background:#dc2626; color:#fff; border:none; padding:5px 10px; border-radius:5px; font-size:12px; cursor:pointer;">Finalizar Chat</button>
    `;
    cargarListaChatsAdmin();
    await refrescarMensajesAdmin();
};

async function refrescarMensajesAdmin() {
    if (!sesionActivaAdmin) return;
    try {
        const res = await fetch(`${API_URL}/admin/chats/${sesionActivaAdmin}/mensajes`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const mensajes = await res.json();
        const box = document.getElementById("chatAdminMensajes");

        box.innerHTML = mensajes.map(m => {
            const esAdmin = m.remitente === "admin";
            const bg = esAdmin ? "#17386d" : (m.remitente === "bot" ? "#e2e8f0" : "#ffffff");
            const color = esAdmin ? "#ffffff" : "#1e293b";
            const border = esAdmin ? "none" : "1px solid #cbd5e1";

            return `
                <div style="align-self: ${esAdmin ? 'flex-end' : 'flex-start'}; max-width: 75%; background: ${bg}; color: ${color}; border: ${border}; padding: 8px 12px; border-radius: 8px; font-size: 13px;">
                    <small style="display:block; font-weight:700; opacity:0.75; margin-bottom:2px;">${m.remitente.toUpperCase()}</small>
                    <span>${m.mensaje}</span>
                </div>
            `;
        }).join("");
        box.scrollTop = box.scrollHeight;
    } catch (e) {
        console.error("Error al refrescar mensajes admin", e);
    }
}

async function enviarRespuestaAdmin(e) {
    e.preventDefault();
    if (!sesionActivaAdmin) return;
    const input = document.getElementById("inputRespuestaAdmin");
    const mensaje = input.value.trim();
    if (!mensaje) return;

    input.value = "";
    try {
        await fetch(`${API_URL}/admin/chats/${sesionActivaAdmin}/responder`, {
            method: "POST",
            headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ mensaje })
        });
        await refrescarMensajesAdmin();
        cargarListaChatsAdmin();
    } catch (err) {
        alert("Error al enviar respuesta");
    }
}

window.cerrarTicketChat = async (idSesion) => {
    if (!confirm("¿Finalizar esta atención y devolver al usuario al asistente automático?")) return;
    try {
        await fetch(`${API_URL}/admin/chats/${idSesion}/responder`, {
            method: "POST",
            headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ cerrar: true })
        });
        sesionActivaAdmin = null;
        document.getElementById("formRespuestaAdmin").style.display = "none";
        document.getElementById("chatAdminHeader").innerHTML = `<span>Selecciona una conversación</span>`;
        document.getElementById("chatAdminMensajes").innerHTML = "";
        cargarListaChatsAdmin();
    } catch (err) {
        alert("Error al finalizar el chat");
    }
};

// ==========================================
// MODALES
// ==========================================
window.abrirModalActividad = () => {
    usuariosSeleccionadosAct = [];
    document.getElementById("actividadId").value = "";
    document.getElementById("modalActividadTitulo").textContent = "Nueva Actividad / Aviso";
    document.getElementById("formActividad").reset();
    document.getElementById("actContenedorEspecifico").style.display = "none";
    renderizarEtiquetasUsuarios('act');
    document.getElementById("modalActividad").style.display = "flex";
};
window.cerrarModalActividad = () => document.getElementById("modalActividad").style.display = "none";

window.abrirModalDocumento = () => {
    usuariosSeleccionadosDoc = [];
    document.getElementById("formDocumento").reset();
    document.getElementById("docContenedorEspecifico").style.display = "none";
    renderizarEtiquetasUsuarios('doc');
    document.getElementById("modalDocumento").style.display = "flex";
};
window.cerrarModalDocumento = () => document.getElementById("modalDocumento").style.display = "none";