
-- 1. USUARIOS
CREATE TABLE public.usuarios (
    id_usuario SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    apellido VARCHAR(100) NOT NULL,
    correo VARCHAR(150) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    rol VARCHAR(20) NOT NULL DEFAULT 'usuario'
        CHECK (rol IN ('admin', 'usuario')),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    codigo_auth_hash TEXT,
    fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. PUBLICACIONES: cursos, talleres, eventos y avisos
CREATE TABLE public.publicaciones (
    id_publicacion SERIAL PRIMARY KEY,
    id_usuario INTEGER REFERENCES public.usuarios(id_usuario)
        ON DELETE SET NULL,
    titulo VARCHAR(200) NOT NULL,
    descripcion TEXT NOT NULL,
    tipo VARCHAR(30) NOT NULL
        CHECK (tipo IN ('curso', 'taller', 'evento', 'aviso')),
    categoria VARCHAR(100),
    modalidad VARCHAR(30)
        CHECK (modalidad IN ('presencial', 'virtual', 'hibrida')),
    ubicacion VARCHAR(255),
    fecha_inicio TIMESTAMP,
    fecha_fin TIMESTAMP,
    costo NUMERIC(10,2) NOT NULL DEFAULT 0
        CHECK (costo >= 0),
    requiere_inscripcion BOOLEAN NOT NULL DEFAULT FALSE,
    requiere_pago BOOLEAN NOT NULL DEFAULT FALSE,
    estado VARCHAR(20) NOT NULL DEFAULT 'borrador'
        CHECK (estado IN ('borrador', 'publicado', 'archivado')),
    fecha_publicacion TIMESTAMP,
    fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. ARCHIVOS ADJUNTOS A PUBLICACIONES
-- Aquí se guardan las rutas de flyers, PDF y otros archivos.
CREATE TABLE public.archivos_publicacion (
    id_archivo SERIAL PRIMARY KEY,
    id_publicacion INTEGER NOT NULL
        REFERENCES public.publicaciones(id_publicacion)
        ON DELETE CASCADE,
    nombre_archivo VARCHAR(255) NOT NULL,
    nombre_original VARCHAR(255) NOT NULL,
    ruta_archivo TEXT NOT NULL,
    tipo_archivo VARCHAR(20) NOT NULL
        CHECK (tipo_archivo IN ('flyer', 'pdf', 'otro')),
    mime_type VARCHAR(100),
    tamano_bytes BIGINT CHECK (tamano_bytes >= 0),
    descargable BOOLEAN NOT NULL DEFAULT TRUE,
    fecha_subida TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. DOCUMENTOS PDF INDEPENDIENTES
CREATE TABLE public.documentos (
    id_documento SERIAL PRIMARY KEY,
    id_usuario INTEGER REFERENCES public.usuarios(id_usuario)
        ON DELETE SET NULL,
    titulo VARCHAR(200) NOT NULL,
    descripcion TEXT,
    categoria VARCHAR(100),
    nombre_archivo VARCHAR(255) NOT NULL,
    nombre_original VARCHAR(255) NOT NULL,
    ruta_archivo TEXT NOT NULL,
    mime_type VARCHAR(100) NOT NULL DEFAULT 'application/pdf'
        CHECK (mime_type = 'application/pdf'),
    tamano_bytes BIGINT CHECK (tamano_bytes >= 0),
    estado VARCHAR(20) NOT NULL DEFAULT 'borrador'
        CHECK (estado IN ('borrador', 'publicado', 'archivado')),
    fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 5. INSCRIPCIONES A CURSOS, TALLERES O EVENTOS
CREATE TABLE public.inscripciones (
    id_inscripcion SERIAL PRIMARY KEY,
    id_usuario INTEGER NOT NULL
        REFERENCES public.usuarios(id_usuario)
        ON DELETE RESTRICT,
    id_publicacion INTEGER NOT NULL
        REFERENCES public.publicaciones(id_publicacion)
        ON DELETE RESTRICT,
    estado VARCHAR(20) NOT NULL DEFAULT 'inscrito'
        CHECK (estado IN (
            'inscrito',
            'en_revision',
            'aprobada',
            'rechazada',
            'cancelada'
        )),
    fecha_inscripcion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    observaciones TEXT,
    UNIQUE (id_usuario, id_publicacion)
);

-- 6. PAGOS Y COMPROBANTES
CREATE TABLE public.pagos (
    id_pago SERIAL PRIMARY KEY,
    id_inscripcion INTEGER NOT NULL
        REFERENCES public.inscripciones(id_inscripcion)
        ON DELETE RESTRICT,
    monto NUMERIC(10,2) NOT NULL CHECK (monto >= 0),
    metodo_pago VARCHAR(50),
    referencia VARCHAR(150),
    comprobante_url TEXT,
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente'
        CHECK (estado IN (
            'pendiente',
            'en_revision',
            'aprobado',
            'rechazado'
        )),
    observaciones TEXT,
    fecha_pago TIMESTAMP,
    fecha_revision TIMESTAMP,
    revisado_por INTEGER
        REFERENCES public.usuarios(id_usuario)
        ON DELETE SET NULL,
    fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- INDICES PARA MEJORAR LAS CONSULTAS
-- ==========================================

CREATE INDEX idx_publicaciones_tipo
    ON public.publicaciones(tipo);

CREATE INDEX idx_publicaciones_estado
    ON public.publicaciones(estado);

CREATE INDEX idx_publicaciones_fecha
    ON public.publicaciones(fecha_inicio);

CREATE INDEX idx_archivos_publicacion
    ON public.archivos_publicacion(id_publicacion);

CREATE INDEX idx_documentos_estado
    ON public.documentos(estado);

CREATE INDEX idx_inscripciones_usuario
    ON public.inscripciones(id_usuario);

CREATE INDEX idx_inscripciones_publicacion
    ON public.inscripciones(id_publicacion);

CREATE INDEX idx_pagos_estado
    ON public.pagos(estado);




INSERT INTO public.usuarios (
    nombre,
    apellido,
    correo,
    password_hash,
    codigo_auth_hash,
    rol,
    activo
) VALUES (
    'Admin',
    'UTEQ',
    'admin@uteq.edu.mx',
    '$2b$10$OZMYxisXs5vHdLiyqA.w3ukNiszSIlughvkkMOVqOobJXOs9rPs.y',
    '$2b$10$iBVoT7ziiL2EC8UaTZcv2ee5Ifp362p57QYPyTOEmPUNj0aSIZSyW',
    'admin',
    TRUE
)
RETURNING id_usuario, nombre, correo, rol, activo;



UPDATE public.usuarios 
SET rol = 'admin' 
WHERE correo = 'admin@uteq.com'; 

SELECT id_usuario, correo, rol, activo FROM public.usuarios;



ALTER TABLE public.usuarios 
ADD COLUMN IF NOT EXISTS tipo_usuario VARCHAR(20) NOT NULL DEFAULT 'externo' 
    CHECK (tipo_usuario IN ('estudiante', 'empleado', 'externo')),
ADD COLUMN IF NOT EXISTS matricula VARCHAR(30) UNIQUE,
ADD COLUMN IF NOT EXISTS numero_empleado VARCHAR(30) UNIQUE;





select * FROM usuarios; 


-- 1. Asegurar la extensión para UUIDs o claves si fuera necesario
CREATE TABLE IF NOT EXISTS usuarios (
    id_usuario SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    apellido VARCHAR(100) NOT NULL,
    correo VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    codigo_auth_hash VARCHAR(255),
    rol VARCHAR(20) DEFAULT 'usuario',
    activo BOOLEAN DEFAULT TRUE,
    tipo_usuario VARCHAR(20) DEFAULT 'externo',
    matricula VARCHAR(30),
    numero_empleado VARCHAR(30),
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Si la tabla ya existía, agregar las columnas faltantes por si acaso
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS codigo_auth_hash VARCHAR(255);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS tipo_usuario VARCHAR(20) DEFAULT 'externo';
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS matricula VARCHAR(30);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS numero_empleado VARCHAR(30);

SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'documentos';


-- 1. Agregar campo 'dirigido_a' en la tabla publicaciones
ALTER TABLE publicaciones 
ADD COLUMN IF NOT EXISTS dirigido_a VARCHAR(50) DEFAULT 'todos';

-- 2. Agregar campo 'dirigido_a' en la tabla documentos
ALTER TABLE documentos 
ADD COLUMN IF NOT EXISTS dirigido_a VARCHAR(50) DEFAULT 'todos';


-- Cambiar/asegurar columna dirigido_a en publicaciones y documentos
ALTER TABLE publicaciones ADD COLUMN IF NOT EXISTS usuarios_especificos TEXT;
ALTER TABLE documentos ADD COLUMN IF NOT EXISTS usuarios_especificos TEXT;



-- 1. Tabla de conversaciones (controla si responde el Bot o el Admin)
CREATE TABLE IF NOT EXISTS chat_sesiones (
    id_sesion SERIAL PRIMARY KEY,
    id_usuario INTEGER NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
    estado VARCHAR(30) DEFAULT 'bot', -- 'bot', 'pendiente_admin', 'en_atencion_admin', 'cerrado'
    intentos_fallidos INTEGER DEFAULT 0,
    fecha_actualizacion TIMESTAMP DEFAULT NOW()
);

-- 2. Tabla de mensajes individuales
CREATE TABLE IF NOT EXISTS chat_mensajes (
    id_mensaje SERIAL PRIMARY KEY,
    id_sesion INTEGER NOT NULL REFERENCES chat_sesiones(id_sesion) ON DELETE CASCADE,
    remitente VARCHAR(20) NOT NULL, -- 'usuario', 'bot', 'admin'
    mensaje TEXT NOT NULL,
    fecha_envio TIMESTAMP DEFAULT NOW()
);