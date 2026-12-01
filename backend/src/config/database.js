require('dotenv').config();
const { Pool } = require('pg');

const isProduction = Boolean(process.env.DATABASE_URL);

const pool = isProduction
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000
    })
  : new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 5432,
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'Marc2003$$',
      database: process.env.DB_NAME || 'Sub_Tec_UTEQ',
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000
    });

pool.on('error', (err) => {
  console.error('Error inesperado en PostgreSQL:', err.message);
});

module.exports = pool;