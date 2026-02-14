const express = require('express');
const router = express.Router();
const db = require('../config/db'); // Importa o pool centralizado

// 1. ROTA: LISTAGEM COMPLETA DO EFETIVO
// 1. ROTA: LISTAGEM COM PAGINAÇÃO
router.get('/', async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 5; // Define 5 registros por página
        const offset = (page - 1) * limit;

        // Busca o total para calcular as páginas
        const [totalRows] = await db.execute('SELECT COUNT(*) as count FROM usuarios');
        const totalItems = totalRows[0].count;
        const totalPages = Math.ceil(totalItems / limit);

        // Busca os dados limitados
        const [rows] = await db.execute(
            `SELECT * FROM usuarios 
             ORDER BY \`status-policia\` DESC, nome_completo ASC 
             LIMIT ? OFFSET ?`,
            [limit.toString(), offset.toString()]
        );

        res.json({ 
            success: true, 
            efetivo: rows,
            pagination: {
                totalItems,
                totalPages,
                currentPage: page
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao buscar efetivo.' });
    }
});

// 2. ROTA: STATUS PARA DASHBOARD (Contagem de Policiais em Serviço)
router.get('/status', async (req, res) => {
    try {
        const [rowsTotal] = await db.execute(
            "SELECT COUNT(*) as total FROM usuarios WHERE `status-policia` = 1"
        );
        const [rowsPatrulha] = await db.execute(
            "SELECT COUNT(*) as patrulha FROM usuarios WHERE `status-policia` = 1 AND posto_patrulha = 1"
        );
        
        res.json({
            total: rowsTotal[0].total,
            posto_patrulha: rowsPatrulha[0].patrulha
        });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao buscar status do efetivo' });
    }
});

// 3. ROTA: ATUALIZAR STATUS DE SERVIÇO (Patrulha)
router.patch('/:id/patrulha', async (req, res) => {
    const { patrulha } = req.body; // 1 = Em serviço, 0 = Fora
    try {
        const [result] = await db.execute(
            'UPDATE usuarios SET posto_patrulha = ? WHERE id = ? AND `status-policia` = 1',
            [patrulha, req.params.id]
        );
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Policial inativo ou não encontrado.' });
        }
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

// 4. ROTA: ATUALIZAR STATUS ADMINISTRATIVO (Ativo/Afastado)
router.patch('/:id/status', async (req, res) => {
    const { status } = req.body;
    try {
        const query = status == 1 
            ? 'UPDATE usuarios SET `status-policia` = ? WHERE id = ?'
            : 'UPDATE usuarios SET `status-policia` = ?, posto_patrulha = 0 WHERE id = ?';
            
        await db.execute(query, [status, req.params.id]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

// 5. ROTAS DE VALIDAÇÃO DE ACESSO POR GRUPAMENTO
// Estas rotas validam se o usuário logado pertence ao grupamento específico
router.get('/v1/maria-da-penha', (req, res) => {
    res.status(200).json({ message: "Acesso autorizado: Maria da Penha", grupamento: req.user.nivelAcesso });
});

router.get('/v1/gtm', (req, res) => {
    res.status(200).json({ message: "Acesso autorizado: Grupo Tático Motorizado", grupamento: req.user.nivelAcesso });
});

router.get('/v1/transito', (req, res) => {
    res.status(200).json({ message: "Acesso autorizado: Grupamento de Trânsito", grupamento: req.user.nivelAcesso });
});

module.exports = router;