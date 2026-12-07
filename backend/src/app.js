require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const pool = require('./config/database');

// Middlewares
const verificarToken = require('./middlewares/auth');
const verificarAdmin = require('./middlewares/admin');
const upload = require('./middlewares/upload');

const app = express();

// Asegurar carpeta uploads
const uploadsPath = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(uploadsPath));

// Servir el frontend estático desde el mismo servidor
const frontendPath = path.join(__dirname, '../../frontend');
app.use(express.static(frontendPath));

// Garantizar tablas de chat al iniciar
async function inicializarTablasChat() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.chat_sesiones (
        id_sesion SERIAL PRIMARY KEY,
        id_usuario INTEGER NOT NULL REFERENCES public.usuarios(id_usuario) ON DELETE CASCADE,
        estado VARCHAR(30) DEFAULT 'bot',
        intentos_fallidos INTEGER DEFAULT 0,
        fecha_actualizacion TIMESTAMP DEFAULT NOW()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.chat_mensajes (
        id_mensaje SERIAL PRIMARY KEY,
        id_sesion INTEGER NOT NULL REFERENCES public.chat_sesiones(id_sesion) ON DELETE CASCADE,
        remitente VARCHAR(20) NOT NULL,
        mensaje TEXT NOT NULL,
        fecha_envio TIMESTAMP DEFAULT NOW()
      );
    `);
  } catch (err) {
    console.error('Error al verificar tablas de chat:', err);
  }
}
inicializarTablasChat();

// Almacenamiento temporal en memoria para códigos de verificación
const codigosPendientes = {};

// ============================================================================
// 1. AUTENTICACIÓN Y USUARIOS
// ============================================================================

app.post('/api/admin/registrar', async (req, res) => {
  try {
    const { nombre, apellido, correo, password, codigo_auth } = req.body;

    if (!nombre || !apellido || !correo || !password || !codigo_auth) {
      return res.status(400).json({
        mensaje: 'Todos los campos son obligatorios (nombre, apellido, correo, password, codigo_auth)'
      });
    }

    const existe = await pool.query('SELECT id_usuario FROM usuarios WHERE correo = $1', [correo]);
    if (existe.rows.length > 0) {
      return res.status(400).json({ mensaje: 'El correo electrónico ya está registrado.' });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const codigo_auth_hash = await bcrypt.hash(codigo_auth, 10);

    const nuevoAdmin = await pool.query(
      `INSERT INTO usuarios (nombre, apellido, correo, password_hash, codigo_auth_hash, rol, activo, tipo_usuario)
       VALUES ($1, $2, $3, $4, $5, 'admin', TRUE, 'empleado')
       RETURNING id_usuario, nombre, apellido, correo, rol, activo, fecha_registro`,
      [nombre, apellido, correo, password_hash, codigo_auth_hash]
    );

    res.status(201).json({
      mensaje: 'Administrador creado con éxito',
      usuario: nuevoAdmin.rows[0]
    });
  } catch (error) {
    console.error('Error al registrar administrador:', error);
    res.status(500).json({ mensaje: 'Error al registrar el administrador en el servidor.' });
  }
});

app.post('/api/usuarios', async (req, res) => {
  try {
    const { tipo_usuario, nombre, apellido, correo, password, matricula, numero_empleado } = req.body;

    if (!nombre || !apellido || !correo || !password) {
      return res.status(400).json({ mensaje: 'Todos los campos son obligatorios' });
    }

    if (tipo_usuario === 'estudiante') {
      if (!matricula) {
        return res.status(400).json({ mensaje: 'La matrícula es obligatoria para estudiantes.' });
      }
      if (!correo.includes(matricula)) {
        return res.status(400).json({ mensaje: 'El correo electrónico debe contener la matrícula ingresada.' });
      }
    }

    if (tipo_usuario === 'empleado' && !numero_empleado) {
      return res.status(400).json({ mensaje: 'El número de empleado es obligatorio.' });
    }

    const existe = await pool.query('SELECT id_usuario FROM usuarios WHERE correo = $1', [correo]);
    if (existe.rows.length > 0) {
      return res.status(400).json({ mensaje: 'El correo electrónico ya está registrado' });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const codigo = Math.floor(100000 + Math.random() * 900000).toString();

    codigosPendientes[correo] = {
      codigo,
      datos: {
        nombre,
        apellido,
        correo,
        password_hash,
        tipo_usuario: tipo_usuario || 'externo',
        matricula: matricula || null,
        numero_empleado: numero_empleado || null
      }
    };

    console.log(`CÓDIGO GENERADO PARA [${correo}]: ${codigo}`);

    res.status(200).json({
      mensaje: 'Código generado correctamente',
      codigo_dev: codigo
    });
  } catch (error) {
    console.error('Error al registrar usuario:', error);
    res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
});

app.post('/api/verificar-codigo', async (req, res) => {
  try {
    const { correo, codigo } = req.body;
    const pendiente = codigosPendientes[correo];

    if (!pendiente) {
      return res.status(400).json({ mensaje: 'No hay un registro pendiente para este correo' });
    }

    if (pendiente.codigo !== codigo) {
      return res.status(400).json({ mensaje: 'El código ingresado es incorrecto' });
    }

    const { nombre, apellido, password_hash, tipo_usuario, matricula, numero_empleado } = pendiente.datos;

    const nuevoUsuario = await pool.query(
      `INSERT INTO usuarios (nombre, apellido, correo, password_hash, rol, activo, tipo_usuario, matricula, numero_empleado)
       VALUES ($1, $2, $3, $4, 'usuario', TRUE, $5, $6, $7)
       RETURNING id_usuario, nombre, apellido, correo, rol, activo, tipo_usuario, fecha_registro`,
      [nombre, apellido, correo, password_hash, tipo_usuario, matricula, numero_empleado]
    );

    delete codigosPendientes[correo];

    res.status(201).json({
      mensaje: 'Usuario verificado y registrado con éxito',
      usuario: nuevoUsuario.rows[0]
    });
  } catch (error) {
    console.error('Error al verificar código:', error);
    res.status(500).json({ mensaje: 'Error interno al registrar el usuario' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { correo, password, codigo_auth } = req.body;

    if (!correo || !password) {
      return res.status(400).json({ mensaje: 'Correo y contraseña requeridos' });
    }

    const resultado = await pool.query('SELECT * FROM usuarios WHERE correo = $1', [correo]);
    if (resultado.rows.length === 0) {
      return res.status(401).json({ mensaje: 'Credenciales inválidas' });
    }

    const usuario = resultado.rows[0];

    if (!usuario.activo) {
      return res.status(403).json({ mensaje: 'La cuenta está desactivada' });
    }

    const passwordValido = await bcrypt.compare(password, usuario.password_hash);
    if (!passwordValido) {
      return res.status(401).json({ mensaje: 'Credenciales inválidas' });
    }

    if (usuario.rol === 'admin') {
      if (!codigo_auth) {
        return res.status(400).json({ mensaje: 'Se requiere código de autenticación para administradores' });
      }

      let codigoValido = false;
      if (usuario.codigo_auth_hash) {
        codigoValido = await bcrypt.compare(codigo_auth, usuario.codigo_auth_hash);
      } else {
        codigoValido = (codigo_auth === '123456');
      }

      if (!codigoValido) {
        return res.status(401).json({ mensaje: 'Código de autenticación incorrecto' });
      }
    }

    const token = jwt.sign(
      { id_usuario: usuario.id_usuario, rol: usuario.rol, correo: usuario.correo, tipo_usuario: usuario.tipo_usuario },
      process.env.JWT_SECRET || 'secreto_sub_tec_uteq',
      { expiresIn: '24h' }
    );

    res.status(200).json({
      mensaje: 'Inicio de sesión exitoso',
      token,
      usuario: {
        id_usuario: usuario.id_usuario,
        nombre: usuario.nombre,
        apellido: usuario.apellido,
        correo: usuario.correo,
        rol: usuario.rol,
        tipo_usuario: usuario.tipo_usuario,
        foto_perfil: usuario.foto_perfil || null,
        division: usuario.division || '',
        carrera: usuario.carrera || ''
      }
    });
  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ mensaje: 'Error al procesar el inicio de sesión' });
  }
});

app.get('/api/perfil', verificarToken, async (req, res) => {
  try {
    const resultado = await pool.query(
      `SELECT id_usuario, nombre, apellido, correo, rol, activo, tipo_usuario, 
              matricula, numero_empleado, foto_perfil, division, carrera, fecha_registro 
       FROM usuarios WHERE id_usuario = $1`,
      [req.usuario.id_usuario]
    );

    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }

    res.status(200).json({ usuario: resultado.rows[0] });
  } catch (error) {
    console.error('Error al obtener perfil:', error);
    res.status(500).json({ mensaje: 'Error al obtener el perfil' });
  }
});

app.put('/api/perfil', verificarToken, upload.single('foto_perfil'), async (req, res) => {
  try {
    const { nombre, apellido, tipo_usuario, division, carrera } = req.body;
    const rutaFoto = req.file ? `/uploads/${req.file.filename}` : null;

    const divFinal = tipo_usuario === 'estudiante' ? (division || null) : null;
    const carFinal = tipo_usuario === 'estudiante' ? (carrera || null) : null;

    const resultado = await pool.query(
      `UPDATE usuarios 
       SET nombre = COALESCE($1, nombre),
           apellido = COALESCE($2, apellido),
           tipo_usuario = COALESCE($3, tipo_usuario),
           division = $4,
           carrera = $5,
           foto_perfil = COALESCE($6, foto_perfil)
       WHERE id_usuario = $7
       RETURNING id_usuario, nombre, apellido, correo, rol, activo, tipo_usuario, matricula, numero_empleado, foto_perfil, division, carrera, fecha_registro`,
      [nombre, apellido, tipo_usuario, divFinal, carFinal, rutaFoto, req.usuario.id_usuario]
    );

    res.status(200).json({
      mensaje: 'Perfil actualizado correctamente',
      usuario: resultado.rows[0]
    });
  } catch (error) {
    console.error('Error al actualizar perfil:', error);
    res.status(500).json({ mensaje: 'Error al actualizar el perfil' });
  }
});

app.get('/api/usuarios', verificarToken, verificarAdmin, async (req, res) => {
  try {
    const resultado = await pool.query(
      `SELECT id_usuario, nombre, apellido, correo, rol, activo, tipo_usuario, 
              matricula, numero_empleado, foto_perfil, division, carrera, fecha_registro 
       FROM usuarios ORDER BY fecha_registro DESC`
    );
    res.status(200).json(resultado.rows);
  } catch (error) {
    console.error('Error al obtener usuarios:', error);
    res.status(500).json({ mensaje: 'Error al obtener la lista de usuarios' });
  }
});

// ============================================================================
// 2. PUBLICACIONES
// ============================================================================

app.get('/api/publicaciones', async (req, res) => {
  try {
    const { tipo, estado, categoria, correo_usuario } = req.query;
    let query = `
      SELECT p.*, 
        json_agg(
          json_build_object(
            'id_archivo', a.id_archivo,
            'nombre_archivo', a.nombre_archivo,
            'ruta_archivo', a.ruta_archivo,
            'tipo_archivo', a.tipo_archivo
          )
        ) FILTER (WHERE a.id_archivo IS NOT NULL) AS archivos
      FROM publicaciones p
      LEFT JOIN archivos_publicacion a ON p.id_publicacion = a.id_publicacion
      WHERE 1=1
    `;
    const params = [];

    if (tipo) {
      params.push(tipo);
      query += ` AND p.tipo = $${params.length}`;
    }

    if (estado && estado !== 'todos') {
      params.push(estado);
      query += ` AND p.estado = $${params.length}`;
    } else if (!estado) {
      query += ` AND p.estado = 'publicado'`;
    }

    if (categoria) {
      params.push(categoria);
      query += ` AND p.categoria = $${params.length}`;
    }

    if (correo_usuario) {
      params.push(correo_usuario);
      query += ` AND (p.dirigido_a = 'todos' OR p.usuarios_especificos LIKE '%' || $${params.length} || '%')`;
    }

    query += ` GROUP BY p.id_publicacion ORDER BY p.fecha_creacion DESC`;

    const resultado = await pool.query(query, params);
    res.status(200).json(resultado.rows);
  } catch (error) {
    console.error('Error al obtener publicaciones:', error);
    res.status(500).json({ mensaje: 'Error al obtener las publicaciones' });
  }
});

app.post('/api/publicaciones', verificarToken, verificarAdmin, upload.single('archivo'), async (req, res) => {
  try {
    const {
      titulo, descripcion, tipo, categoria, modalidad,
      ubicacion, fecha_inicio, fecha_fin, costo,
      requiere_inscripcion, requiere_pago, estado, dirigido_a, usuarios_especificos
    } = req.body;

    if (!titulo || !descripcion || !tipo) {
      return res.status(400).json({ mensaje: 'Título, descripción y tipo son requeridos' });
    }

    const nuevaPublicacion = await pool.query(
      `INSERT INTO publicaciones (
        id_usuario, titulo, descripcion, tipo, categoria, modalidad,
        ubicacion, fecha_inicio, fecha_fin, costo,
        requiere_inscripcion, requiere_pago, estado, dirigido_a, usuarios_especificos, fecha_publicacion
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING *`,
      [
        req.usuario.id_usuario, titulo, descripcion, tipo, categoria || null, modalidad || null,
        ubicacion || null, fecha_inicio || null, fecha_fin || null, costo || 0,
        requiere_inscripcion === 'true' || requiere_inscripcion === true,
        requiere_pago === 'true' || requiere_pago === true,
        estado || 'borrador',
        dirigido_a || 'todos',
        usuarios_especificos || 'todos',
        (estado === 'publicado') ? new Date() : null
      ]
    );

    const publicacion = nuevaPublicacion.rows[0];

    if (req.file) {
      const tipoArchivo = req.file.mimetype.includes('pdf') ? 'pdf' : 'flyer';
      await pool.query(
        `INSERT INTO archivos_publicacion (
          id_publicacion, nombre_archivo, nombre_original, ruta_archivo, tipo_archivo, mime_type, tamano_bytes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          publicacion.id_publicacion,
          req.file.filename,
          req.file.originalname,
          `/uploads/${req.file.filename}`,
          tipoArchivo,
          req.file.mimetype,
          req.file.size
        ]
      );
    }

    res.status(201).json({
      mensaje: 'Publicación creada exitosamente',
      publicacion
    });
  } catch (error) {
    console.error('Error al crear publicación:', error);
    res.status(500).json({ mensaje: 'Error al crear la publicación' });
  }
});

app.put('/api/publicaciones/:id', verificarToken, verificarAdmin, upload.single('archivo'), async (req, res) => {
  try {
    const { id } = req.params;
    const {
      titulo, descripcion, tipo, categoria, modalidad,
      ubicacion, fecha_inicio, fecha_fin, costo,
      requiere_inscripcion, requiere_pago, estado, dirigido_a, usuarios_especificos
    } = req.body;

    const actualizada = await pool.query(
      `UPDATE publicaciones SET
        titulo = COALESCE($1, titulo),
        descripcion = COALESCE($2, descripcion),
        tipo = COALESCE($3, tipo),
        categoria = COALESCE($4, categoria),
        modalidad = COALESCE($5, modalidad),
        ubicacion = COALESCE($6, ubicacion),
        fecha_inicio = COALESCE($7, fecha_inicio),
        fecha_fin = COALESCE($8, fecha_fin),
        costo = COALESCE($9, costo),
        requiere_inscripcion = $10,
        requiere_pago = $11,
        estado = COALESCE($12, estado),
        dirigido_a = COALESCE($13, dirigido_a),
        usuarios_especificos = COALESCE($14, usuarios_especificos),
        fecha_actualizacion = NOW()
       WHERE id_publicacion = $15
       RETURNING *`,
      [
        titulo, descripcion, tipo, categoria || null, modalidad || null,
        ubicacion || null, fecha_inicio || null, fecha_fin || null, costo || 0,
        requiere_inscripcion === 'true' || requiere_inscripcion === true,
        requiere_pago === 'true' || requiere_pago === true,
        estado || 'publicado',
        dirigido_a || 'todos',
        usuarios_especificos || 'todos',
        id
      ]
    );

    if (actualizada.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Publicación no encontrada' });
    }

    if (req.file) {
      const tipoArchivo = req.file.mimetype.includes('pdf') ? 'pdf' : 'flyer';
      await pool.query('DELETE FROM archivos_publicacion WHERE id_publicacion = $1', [id]);
      await pool.query(
        `INSERT INTO archivos_publicacion (
          id_publicacion, nombre_archivo, nombre_original, ruta_archivo, tipo_archivo, mime_type, tamano_bytes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          req.file.filename,
          req.file.originalname,
          `/uploads/${req.file.filename}`,
          tipoArchivo,
          req.file.mimetype,
          req.file.size
        ]
      );
    }

    res.status(200).json({
      mensaje: 'Publicación actualizada exitosamente',
      publicacion: actualizada.rows[0]
    });
  } catch (error) {
    console.error('Error al actualizar publicación:', error);
    res.status(500).json({ mensaje: 'Error al actualizar la publicación' });
  }
});

app.delete('/api/publicaciones/:id', verificarToken, verificarAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    await pool.query('DELETE FROM inscripciones WHERE id_publicacion = $1', [id]);
    await pool.query('DELETE FROM archivos_publicacion WHERE id_publicacion = $1', [id]);

    const resultado = await pool.query('DELETE FROM publicaciones WHERE id_publicacion = $1 RETURNING *', [id]);

    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Publicación no encontrada' });
    }

    res.status(200).json({ mensaje: 'Publicación eliminada correctamente' });
  } catch (error) {
    console.error('Error al eliminar publicación:', error);
    res.status(500).json({ mensaje: 'Error al eliminar la publicación' });
  }
});

// ============================================================================
// 3. DOCUMENTOS PDF
// ============================================================================

app.get('/api/documentos', async (req, res) => {
  try {
    const { correo_usuario } = req.query;
    let query = `SELECT * FROM documentos WHERE estado = 'publicado'`;
    const params = [];

    if (correo_usuario) {
      params.push(correo_usuario);
      query += ` AND (dirigido_a = 'todos' OR usuarios_especificos LIKE '%' || $${params.length} || '%')`;
    }

    query += ` ORDER BY fecha_creacion DESC`;

    const resultado = await pool.query(query, params);
    res.status(200).json(resultado.rows);
  } catch (error) {
    console.error('Error al consultar documentos:', error);
    res.status(500).json({ mensaje: 'Error al consultar documentos' });
  }
});

app.post('/api/documentos', verificarToken, verificarAdmin, upload.single('documento'), async (req, res) => {
  try {
    const { titulo, categoria, descripcion, dirigido_a, usuarios_especificos } = req.body;

    if (!req.file) {
      return res.status(400).json({ mensaje: 'El archivo PDF es obligatorio' });
    }

    const id_usuario = req.usuario ? req.usuario.id_usuario : null;
    const nombre_archivo = req.file.filename;
    const nombre_original = req.file.originalname;
    const ruta_archivo = `/uploads/${req.file.filename}`;
    const mime_type = req.file.mimetype;
    const tamano_bytes = req.file.size;

    const resultado = await pool.query(
      `INSERT INTO documentos (
        id_usuario, titulo, descripcion, categoria, nombre_archivo, nombre_original,
        ruta_archivo, mime_type, tamano_bytes, estado, dirigido_a, usuarios_especificos,
        fecha_creacion, fecha_actualizacion
      )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'publicado', $10, $11, NOW(), NOW()) 
       RETURNING *`,
      [
        id_usuario,
        titulo || 'Documento sin título',
        descripcion || '',
        categoria || 'General',
        nombre_archivo,
        nombre_original,
        ruta_archivo,
        mime_type,
        tamano_bytes,
        dirigido_a || 'todos',
        usuarios_especificos || 'todos'
      ]
    );

    res.status(201).json({
      mensaje: 'Documento PDF publicado exitosamente',
      documento: resultado.rows[0]
    });
  } catch (error) {
    console.error('Error al publicar documento PDF:', error);
    res.status(500).json({ mensaje: 'Error al guardar el PDF en la base de datos.', error: error.message });
  }
});

// ============================================================================
// 4. INSCRIPCIONES (USUARIO Y ADMIN)
// ============================================================================

app.post('/api/inscripciones', verificarToken, upload.single('comprobante'), async (req, res) => {
  try {
    const { id_publicacion, monto, metodo_pago } = req.body;
    const id_usuario = req.usuario.id_usuario;
    const comprobante_url = req.file ? `/uploads/${req.file.filename}` : null;

    if (!id_publicacion) {
      return res.status(400).json({ mensaje: 'La actividad es obligatoria.' });
    }

    const existe = await pool.query(
      'SELECT id_inscripcion FROM inscripciones WHERE id_usuario = $1 AND id_publicacion = $2',
      [id_usuario, id_publicacion]
    );
    if (existe.rows.length > 0) {
      return res.status(400).json({ mensaje: 'Ya tienes una solicitud registrada para esta actividad.' });
    }

    const nueva = await pool.query(
      `INSERT INTO inscripciones (id_usuario, id_publicacion, estado, estado_inscripcion, monto, metodo_pago, comprobante_url)
       VALUES ($1, $2, 'en_revision', 'pendiente', $3, $4, $5)
       RETURNING *`,
      [id_usuario, id_publicacion, monto || 0, metodo_pago || 'Transferencia', comprobante_url]
    );

    res.status(201).json({
      mensaje: 'Inscripción registrada correctamente',
      inscripcion: nueva.rows[0]
    });
  } catch (error) {
    console.error('Error al registrar inscripción:', error);
    res.status(500).json({ mensaje: 'Error al registrar la inscripción' });
  }
});

app.get('/api/mis-inscripciones', verificarToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT i.id_inscripcion, i.estado_inscripcion AS estado, i.monto, i.metodo_pago, i.fecha_inscripcion,
              p.titulo, p.tipo, p.modalidad
       FROM inscripciones i
       JOIN publicaciones p ON i.id_publicacion = p.id_publicacion
       WHERE i.id_usuario = $1
       ORDER BY i.fecha_inscripcion DESC`,
      [req.usuario.id_usuario]
    );
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Error al obtener mis inscripciones:', error);
    res.status(500).json({ mensaje: 'Error al obtener tus inscripciones' });
  }
});

app.get('/api/admin/inscripciones', verificarToken, verificarAdmin, async (req, res) => {
  try {
    const query = `
      SELECT i.id_inscripcion, i.estado_inscripcion, i.monto, i.comprobante_url, i.fecha_inscripcion,
             u.nombre, u.apellido, u.correo,
             p.titulo AS actividad
      FROM inscripciones i
      JOIN usuarios u ON i.id_usuario = u.id_usuario
      JOIN publicaciones p ON i.id_publicacion = p.id_publicacion
      ORDER BY i.fecha_inscripcion DESC
    `;
    const result = await pool.query(query);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Error al obtener inscripciones:', error);
    res.status(500).json({ mensaje: 'Error al consultar inscripciones.' });
  }
});

app.put('/api/admin/inscripciones/:id/estado', verificarToken, verificarAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    let { estado } = req.body;

    let dbEstado = estado;
    if (estado === 'inscrito') dbEstado = 'aprobada';
    if (estado === 'en_revision') dbEstado = 'pendiente';

    const result = await pool.query(
      `UPDATE inscripciones SET estado_inscripcion = $1, estado = $1 WHERE id_inscripcion = $2 RETURNING *`,
      [dbEstado, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Inscripción no encontrada' });
    }

    res.status(200).json({ mensaje: 'Estado actualizado', inscripcion: result.rows[0] });
  } catch (error) {
    console.error('Error al actualizar estado:', error);
    res.status(500).json({ mensaje: 'Error al actualizar el estado de la inscripción' });
  }
});

// ============================================================================
// 5. CHATBOT AUTOMÁTICO CON ESCALAMIENTO A ADMINISTRADOR
// ============================================================================

function evaluarRespuestaBot(textoUsuario) {
  const msg = textoUsuario.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  if (msg.includes("admin") || msg.includes("humano") || msg.includes("asesor") || msg.includes("persona") || msg.includes("ayuda urgente")) {
    return { encontrado: false, forzarTransferencia: true };
  }

  if (msg.includes("hola") || msg.includes("buenos dias") || msg.includes("buenas tardes")) {
    return { encontrado: true, respuesta: "¡Hola! Soy el asistente virtual de Sub_Tec UTEQ. Puedo ayudarte con dudas sobre: inscripciones, pagos, documentos PDF, horarios o constancias. ¿Qué necesitas saber?" };
  }
  if (msg.includes("pago") || msg.includes("costo") || msg.includes("transferencia") || msg.includes("comprobante") || msg.includes("efectivo")) {
    return { encontrado: true, respuesta: "Para actividades con costo puedes pagar por Transferencia (SPEI), Depósito o Efectivo. Sube tu comprobante en formato imagen o PDF al inscribirte; si pagas en efectivo, acude directamente a la ventanilla de la Subdirección." };
  }
  if (msg.includes("inscri") || msg.includes("curso") || msg.includes("taller") || msg.includes("registrarme")) {
    return { encontrado: true, respuesta: "Para inscribirte ve a la sección 'Actividades disponibles', elige el curso o taller de tu interés y haz clic en 'Inscribirme'. Podrás ver el estatus en 'Mis inscripciones'." };
  }
  if (msg.includes("pdf") || msg.includes("documento") || msg.includes("formato") || msg.includes("reglamento")) {
    return { encontrado: true, respuesta: "En la pestaña 'Documentos PDF' encontrarás todos los reglamentos, convocatorias y formatos públicos o asignados directamente a tu correo institucional." };
  }
  if (msg.includes("horario") || msg.includes("ubicacion") || msg.includes("donde") || msg.includes("oficina")) {
    return { encontrado: true, respuesta: "La atención en ventanilla de la Subdirección Tecnológica UTEQ es de lunes a viernes de 8:00 a 16:00 hrs." };
  }
  if (msg.includes("constancia") || msg.includes("certificado") || msg.includes("diploma")) {
    return { encontrado: true, respuesta: "Las constancias se liberan una vez concluida la actividad y validada tu asistencia por el coordinador correspondiente." };
  }

  return { encontrado: false, forzarTransferencia: false };
}

app.get('/api/chat/mi-sesion', verificarToken, async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;

    let sesionRes = await pool.query(
      `SELECT * FROM chat_sesiones WHERE id_usuario = $1 AND estado != 'cerrado' ORDER BY id_sesion DESC LIMIT 1`,
      [idUsuario]
    );

    if (sesionRes.rows.length === 0) {
      sesionRes = await pool.query(
        `INSERT INTO chat_sesiones (id_usuario, estado, intentos_fallidos) VALUES ($1, 'bot', 0) RETURNING *`,
        [idUsuario]
      );
      await pool.query(
        `INSERT INTO chat_mensajes (id_sesion, remitente, mensaje) VALUES ($1, 'bot', $2)`,
        [sesionRes.rows[0].id_sesion, '¡Bienvenido al soporte de Sub_Tec UTEQ! Pregúntame sobre inscripciones, pagos, horarios o documentos PDF.']
      );
    }

    const sesion = sesionRes.rows[0];
    const mensajes = await pool.query(
      `SELECT * FROM chat_mensajes WHERE id_sesion = $1 ORDER BY fecha_envio ASC`,
      [sesion.id_sesion]
    );

    res.status(200).json({ sesion, mensajes: mensajes.rows });
  } catch (error) {
    console.error('Error en mi-sesion chat:', error);
    res.status(500).json({ mensaje: 'Error al cargar el chat' });
  }
});

app.post('/api/chat/enviar', verificarToken, async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;
    const { mensaje } = req.body;

    if (!mensaje || !mensaje.trim()) {
      return res.status(400).json({ mensaje: 'El mensaje no puede estar vacío' });
    }

    let sesionRes = await pool.query(
      `SELECT * FROM chat_sesiones WHERE id_usuario = $1 AND estado != 'cerrado' ORDER BY id_sesion DESC LIMIT 1`,
      [idUsuario]
    );

    if (sesionRes.rows.length === 0) {
      sesionRes = await pool.query(
        `INSERT INTO chat_sesiones (id_usuario, estado, intentos_fallidos) VALUES ($1, 'bot', 0) RETURNING *`,
        [idUsuario]
      );
    }

    const sesion = sesionRes.rows[0];

    await pool.query(
      `INSERT INTO chat_mensajes (id_sesion, remitente, mensaje) VALUES ($1, 'usuario', $2)`,
      [sesion.id_sesion, mensaje.trim()]
    );

    const textoLimpio = mensaje.trim().toLowerCase();
    if (textoLimpio === 'reiniciar' || textoLimpio === 'bot') {
      await pool.query(
        `UPDATE chat_sesiones SET estado = 'bot', intentos_fallidos = 0, fecha_actualizacion = NOW() WHERE id_sesion = $1`,
        [sesion.id_sesion]
      );
      await pool.query(
        `INSERT INTO chat_mensajes (id_sesion, remitente, mensaje) VALUES ($1, 'bot', $2)`,
        [sesion.id_sesion, '🔄 Asistente automático reactivado. Pregúntame sobre pagos, inscripciones, documentos PDF u horarios.']
      );
      return res.status(200).json({ estado: 'bot' });
    }

    if (sesion.estado === 'pendiente_admin' || sesion.estado === 'en_atencion_admin') {
      await pool.query(`UPDATE chat_sesiones SET fecha_actualizacion = NOW() WHERE id_sesion = $1`, [sesion.id_sesion]);
      return res.status(200).json({ estado: sesion.estado });
    }

    const evalBot = evaluarRespuestaBot(mensaje);

    if (evalBot.encontrado) {
      await pool.query(
        `INSERT INTO chat_mensajes (id_sesion, remitente, mensaje) VALUES ($1, 'bot', $2)`,
        [sesion.id_sesion, evalBot.respuesta]
      );
      await pool.query(`UPDATE chat_sesiones SET intentos_fallidos = 0, fecha_actualizacion = NOW() WHERE id_sesion = $1`, [sesion.id_sesion]);
      return res.status(200).json({ estado: 'bot' });
    }

    const nuevosIntentos = sesion.intentos_fallidos + 1;

    if (evalBot.forzarTransferencia || nuevosIntentos >= 2) {
      await pool.query(
        `UPDATE chat_sesiones SET estado = 'pendiente_admin', intentos_fallidos = $1, fecha_actualizacion = NOW() WHERE id_sesion = $2`,
        [nuevosIntentos, sesion.id_sesion]
      );
      await pool.query(
        `INSERT INTO chat_mensajes (id_sesion, remitente, mensaje) VALUES ($1, 'bot', $2)`,
        [sesion.id_sesion, '⚠️ He alcanzado mi límite de respuestas automáticas para esta consulta. He transferido tu conversación a un Administrador de la Subdirección. Te responderá por este mismo medio en breve (escribe "reiniciar" si deseas volver al bot).']
      );
      return res.status(200).json({ estado: 'pendiente_admin' });
    } else {
      await pool.query(
        `UPDATE chat_sesiones SET intentos_fallidos = $1, fecha_actualizacion = NOW() WHERE id_sesion = $2`,
        [nuevosIntentos, sesion.id_sesion]
      );
      await pool.query(
        `INSERT INTO chat_mensajes (id_sesion, remitente, mensaje) VALUES ($1, 'bot', $2)`,
        [sesion.id_sesion, 'No tengo información exacta sobre eso. Intenta preguntar sobre: pagos, inscripciones, documentos PDF u horarios (si vuelvo a no entender, te transferiré con un administrador).']
      );
      return res.status(200).json({ estado: 'bot' });
    }
  } catch (error) {
    console.error('Error al procesar mensaje de chat:', error);
    res.status(500).json({ mensaje: 'Error al enviar mensaje' });
  }
});

app.get('/api/admin/chats', verificarToken, verificarAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT s.id_sesion, s.estado, s.fecha_actualizacion,
             u.nombre, u.apellido, u.correo,
             (SELECT mensaje FROM chat_mensajes WHERE id_sesion = s.id_sesion ORDER BY fecha_envio DESC LIMIT 1) AS ultimo_mensaje
      FROM chat_sesiones s
      JOIN usuarios u ON s.id_usuario = u.id_usuario
      WHERE s.estado IN ('pendiente_admin', 'en_atencion_admin')
      ORDER BY s.fecha_actualizacion DESC
    `);
    res.status(200).json(result.rows);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al consultar chats' });
  }
});

app.get('/api/admin/chats/:id_sesion/mensajes', verificarToken, verificarAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM chat_mensajes WHERE id_sesion = $1 ORDER BY fecha_envio ASC`,
      [req.params.id_sesion]
    );
    res.status(200).json(result.rows);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al cargar mensajes' });
  }
});

app.post('/api/admin/chats/:id_sesion/responder', verificarToken, verificarAdmin, async (req, res) => {
  try {
    const { id_sesion } = req.params;
    const { mensaje, cerrar } = req.body;

    if (cerrar) {
      await pool.query(
        `INSERT INTO chat_mensajes (id_sesion, remitente, mensaje) VALUES ($1, 'bot', $2)`,
        [id_sesion, '✅ El administrador ha finalizado esta atención. Si escribes de nuevo, el asistente virtual volverá a atenderte.']
      );
      await pool.query(`UPDATE chat_sesiones SET estado = 'cerrado', fecha_actualizacion = NOW() WHERE id_sesion = $1`, [id_sesion]);
      return res.status(200).json({ mensaje: 'Chat cerrado' });
    }

    await pool.query(
      `INSERT INTO chat_mensajes (id_sesion, remitente, mensaje) VALUES ($1, 'admin', $2)`,
      [id_sesion, mensaje]
    );
    await pool.query(
      `UPDATE chat_sesiones SET estado = 'en_atencion_admin', fecha_actualizacion = NOW() WHERE id_sesion = $1`,
      [id_sesion]
    );

    res.status(200).json({ mensaje: 'Respuesta enviada' });
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al responder chat' });
  }
});

// Ruta raíz explícita al login del frontend
app.get('/', (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor Sub_Tec_UTEQ corriendo en el puerto ${PORT}`);
});