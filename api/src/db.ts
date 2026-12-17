// Connexion à PostgreSQL, partagée par toutes les routes
import 'dotenv/config';
import { Pool, types } from 'pg';

// Les dates restent telles quelles ("2025-11-28") : pas de décalage de fuseau horaire.
types.setTypeParser(1082, (v) => v);
// Les nombres à virgule (coefficients) arrivent en nombre, pas en texte.
types.setTypeParser(1700, (v) => parseFloat(v));

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
