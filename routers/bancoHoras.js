const express = require('express');
const router = express.Router();
const db = require('../config/db'); // Importa a conexão centralizada

// Rota de Listagem (Exemplo de como fica no módulo)
router.get('/lista-geral', async (req, res) => {
    try {
        const [rows] = await db.execute(`
            SELECT u.id as usuario_id, u.nome_guerra, u.matricula, u.\`status-policia\` as status,
            COALESCE(SUM(bh.quantidade_horas), 0) as total_horas
            FROM usuarios u
            LEFT JOIN banco_horas_creditos bh ON u.id = bh.usuario_id
            GROUP BY u.id, u.nome_guerra, u.matricula, u.\`status-policia\`
            ORDER BY u.nome_guerra ASC
        `);
        res.json({ success: true, lista: rows });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;