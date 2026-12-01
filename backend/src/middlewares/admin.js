const verificarAdmin = (req, res, next) => {
    if (!req.usuario) {
        return res.status(401).json({
            mensaje: 'Usuario no autenticado'
        });
    }

    // Convertimos el rol a minúsculas antes de comparar ('ADMIN' o 'admin')
    const rol = String(req.usuario.rol || '').toLowerCase();

    if (rol !== 'admin') {
        return res.status(403).json({
            mensaje: 'Acceso exclusivo para administradores'
        });
    }

    next();
};

module.exports = verificarAdmin;