// Connexion à PostgreSQL, partagée par tout le serveur
require('dotenv').config();
const { Pool, types } = require('pg');

// Les colonnes DATE sont rendues telles quelles ("2026-07-18") : pas de décalage de fuseau horaire.
types.setTypeParser(1082, (valeur) => valeur);

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

module.exports = pool;
