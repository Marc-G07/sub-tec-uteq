const BASE_URL = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ? "http://localhost:3000"
    : window.location.origin;
const API_URL = `${BASE_URL}/api`;

const userTab = document.getElementById("userTab");
const adminTab = document.getElementById("adminTab");
const loginView = document.getElementById("loginView");
const registerView = document.getElementById("registerView");
const verifyView = document.getElementById("verifyView");
const registerLink = document.getElementById("registerLink");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const verifyForm = document.getElementById("verifyForm");

const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const adminCodeInput = document.getElementById("adminCode");
const codeField = document.getElementById("codeField");
const loginButton = document.getElementById("loginButton");
const togglePassword = document.getElementById("togglePassword");

const loginMessage = document.getElementById("loginMessage");
const registerMessage = document.getElementById("registerMessage");
const verifyMessage = document.getElementById("verifyMessage");

const openRegister = document.getElementById("openRegister");
const backToLogin = document.getElementById("backToLogin");
const cancelVerify = document.getElementById("cancelVerify");

const registerPassword = document.getElementById("registerPassword");
const confirmPassword = document.getElementById("confirmPassword");

const regTipoUsuario = document.getElementById("regTipoUsuario");
const groupMatricula = document.getElementById("groupMatricula");
const groupEmpleado = document.getElementById("groupEmpleado");
const regMatricula = document.getElementById("regMatricula");
const regNumeroEmpleado = document.getElementById("regNumeroEmpleado");
const regNombre = document.getElementById("regNombre");
const regApellido = document.getElementById("regApellido");
const registerEmail = document.getElementById("registerEmail");
const verifyCodeInput = document.getElementById("verifyCode");

let currentMode = "user";
let pendingUserEmail = ""; 

const yearSpan = document.getElementById("year");
if (yearSpan) {
    yearSpan.textContent = new Date().getFullYear();
}

function showMessage(element, message, type = "error") {
    if (!element) return;
    element.textContent = message;
    element.className = `form-message show ${type}`;
}

function clearMessage(element) {
    if (!element) return;
    element.textContent = "";
    element.className = "form-message";
}

async function readResponse(response) {
    const text = await response.text();
    if (!text) return {};
    try {
        return JSON.parse(text);
    } catch {
        return { mensaje: text };
    }
}

function getErrorMessage(data, fallback) {
    return data.mensaje || data.message || data.error || fallback;
}

function changeMode(mode) {
    currentMode = mode;
    const isAdmin = mode === "admin";

    userTab.classList.toggle("active", !isAdmin);
    adminTab.classList.toggle("active", isAdmin);

    codeField.classList.toggle("hidden", !isAdmin);
    codeField.style.display = isAdmin ? "block" : "none";

    adminCodeInput.required = isAdmin;

    registerLink.classList.toggle("hidden", isAdmin);
    registerLink.style.display = isAdmin ? "none" : "flex";

    loginButton.textContent = isAdmin ? "Acceder como administrador" : "Iniciar sesión";

    adminCodeInput.value = "";
    clearMessage(loginMessage);
    loginForm.reset();
}

userTab.addEventListener("click", () => changeMode("user"));
adminTab.addEventListener("click", () => changeMode("admin"));

openRegister.addEventListener("click", () => {
    loginView.classList.add("hidden");
    loginView.style.display = "none";
    
    registerView.classList.remove("hidden");
    registerView.style.display = "block";

    registerForm.reset();
    cambiarTipoUsuario();
    clearMessage(registerMessage);
});

backToLogin.addEventListener("click", () => {
    registerView.classList.add("hidden");
    registerView.style.display = "none";
    
    verifyView.classList.add("hidden");
    verifyView.style.display = "none";

    loginView.classList.remove("hidden");
    loginView.style.display = "block";

    changeMode("user");
    clearMessage(loginMessage);
    emailInput.focus();
});

cancelVerify.addEventListener("click", () => {
    verifyView.classList.add("hidden");
    verifyView.style.display = "none";

    registerView.classList.remove("hidden");
    registerView.style.display = "block";
    clearMessage(registerMessage);
});

togglePassword.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";
    passwordInput.type = isHidden ? "text" : "password";
    togglePassword.textContent = isHidden ? "Ocultar" : "Mostrar";
});

document.querySelectorAll("[data-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
        const input = document.getElementById(button.dataset.toggle);
        if (!input) return;
        const isHidden = input.type === "password";
        input.type = isHidden ? "text" : "password";
        button.textContent = isHidden ? "Ocultar" : "Mostrar";
    });
});

window.cambiarTipoUsuario = function() {
    const tipo = regTipoUsuario.value;
    groupMatricula.style.display = tipo === "estudiante" ? "block" : "none";
    groupEmpleado.style.display = tipo === "empleado" ? "block" : "none";
    
    regMatricula.value = "";
    regNumeroEmpleado.value = "";
    clearMessage(registerMessage);
};

// INICIO DE SESIÓN
loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage(loginMessage);

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const adminCode = adminCodeInput.value;

    if (!email || !password) {
        showMessage(loginMessage, "Completa tu correo electrónico y contraseña.");
        return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "Verificando acceso...";

    try {
        const payload = { correo: email, password: password };
        if (currentMode === "admin") payload.codigo_auth = adminCode;

        const response = await fetch(`${API_URL}/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        const data = await readResponse(response);

        if (!response.ok) {
            showMessage(loginMessage, getErrorMessage(data, "No se pudo iniciar sesión. Revisa tus datos."));
            return;
        }

        const usuario = data.usuario || data.user || {};
        const rol = String(usuario.rol || data.rol || "").toUpperCase();

        sessionStorage.setItem("token", data.token);
        sessionStorage.setItem("usuario", JSON.stringify(usuario));

        window.location.href = rol === "ADMIN" ? "admin.html" : "panel.html";

    } catch (error) {
        showMessage(loginMessage, "No se pudo conectar con el servidor.");
    } finally {
        loginButton.disabled = false;
        loginButton.textContent = currentMode === "admin" ? "Acceder como administrador" : "Iniciar sesión";
    }
});

// REGISTRO DE USUARIOS
registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage(registerMessage);

    const tipo_usuario = regTipoUsuario.value;
    const nombre = regNombre.value.trim();
    const apellido = regApellido.value.trim();
    const email = registerEmail.value.trim();
    const password = registerPassword.value;
    const confirmation = confirmPassword.value;
    const matricula = regMatricula.value.trim();
    const numero_empleado = regNumeroEmpleado.value.trim();

    if (!nombre || !apellido || !email || !password || !confirmation) {
        showMessage(registerMessage, "Completa todos los campos obligatorios.");
        return;
    }

    if (tipo_usuario === "estudiante") {
        if (!matricula) {
            showMessage(registerMessage, "La matrícula es obligatoria para estudiantes.");
            regMatricula.focus();
            return;
        }
        if (!email.includes(matricula)) {
            showMessage(registerMessage, `El correo electrónico debe incluir la matrícula ingresada (Ej: ${matricula}@alumnos.uteq.edu.mx).`);
            registerEmail.focus();
            return;
        }
    }

    if (tipo_usuario === "empleado" && !numero_empleado) {
        showMessage(registerMessage, "El número de empleado es obligatorio.");
        regNumeroEmpleado.focus();
        return;
    }

    if (password.length < 8) {
        showMessage(registerMessage, "La contraseña debe tener al menos ocho caracteres.");
        registerPassword.focus();
        return;
    }

    if (password !== confirmation) {
        showMessage(registerMessage, "Las contraseñas no coinciden.");
        confirmPassword.focus();
        return;
    }

    const submitButton = registerForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = "Procesando...";

    try {
        const payload = {
            tipo_usuario, nombre, apellido, correo: email, password,
            matricula: tipo_usuario === "estudiante" ? matricula : null,
            numero_empleado: tipo_usuario === "empleado" ? numero_empleado : null
        };

        const response = await fetch(`${API_URL}/usuarios`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        const data = await readResponse(response);

        if (!response.ok) {
            showMessage(registerMessage, getErrorMessage(data, "No se pudo iniciar el registro."));
            return;
        }

        pendingUserEmail = email;

        if (data.codigo_dev) {
            alert(`[CÓDIGO DE VERIFICACIÓN]\nTu código de acceso es: ${data.codigo_dev}`);
        }

        registerView.classList.add("hidden");
        registerView.style.display = "none";
        
        verifyView.classList.remove("hidden");
        verifyView.style.display = "block";

        verifyCodeInput.value = "";
        verifyCodeInput.focus();
        clearMessage(verifyMessage);

    } catch (error) {
        showMessage(registerMessage, "No se pudo conectar con el servidor.");
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Crear mi cuenta";
    }
});

// VERIFICACIÓN DEL CÓDIGO
verifyForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage(verifyMessage);

    const codigo = verifyCodeInput.value.trim();

    if (!codigo || codigo.length !== 6) {
        showMessage(verifyMessage, "Ingresa el código completo de 6 dígitos.");
        return;
    }

    const submitButton = document.getElementById("verifyButton");
    submitButton.disabled = true;
    submitButton.textContent = "Verificando...";

    try {
        const response = await fetch(`${API_URL}/verificar-codigo`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ correo: pendingUserEmail, codigo })
        });

        const data = await readResponse(response);

        if (!response.ok) {
            showMessage(verifyMessage, getErrorMessage(data, "El código es incorrecto o ha expirado."));
            return;
        }

        showMessage(verifyMessage, "¡Cuenta activada correctamente! Redirigiendo...", "success");

        setTimeout(() => {
            verifyView.classList.add("hidden");
            verifyView.style.display = "none";

            loginView.classList.remove("hidden");
            loginView.style.display = "block";

            changeMode("user");
            emailInput.value = pendingUserEmail;
            passwordInput.focus();
            clearMessage(loginMessage);
        }, 1500);

    } catch (error) {
        showMessage(verifyMessage, "Error al conectar con el servidor.");
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Confirmar y activar cuenta";
    }
});