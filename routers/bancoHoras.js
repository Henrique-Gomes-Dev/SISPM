const express = require('express');
const router = express.Router();
const db = require('../config/db');
const multer = require('multer');
const path = require('path');

// Configuração para salvar os PDFs de relatórios
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/uploads/');
    },
    filename: (req, file, cb) => {
        // Gera um nome único: usuarioID-data-nomeoriginal.pdf
        const uniqueName = Date.now() + '-' + file.originalname;
        cb(null, uniqueName);
    }
});
const upload = multer({ storage: storage });

// ROTA: NOVO LANÇAMENTO DE CRÉDITO (CORREÇÃO DO ERRO)
router.post('/cadastrar', upload.single('relatorio_pdf'), async (req, res) => {
    const { usuario_id, tipo_apreensao, quantidade_horas, motivo } = req.body;
    const arquivo_pdf = req.file ? req.file.filename : null;

    try {
        const query = `
            INSERT INTO banco_horas_creditos 
            (usuario_id, tipo_apreensao, quantidade_horas, motivo, arquivo_pdf, data_registro) 
            VALUES (?, ?, ?, ?, ?, NOW())`;
        
        await db.execute(query, [
            usuario_id, 
            tipo_apreensao, 
            quantidade_horas, 
            motivo, 
            arquivo_pdf
        ]);

        res.json({ success: true, message: "Crédito lançado com sucesso!" });
    } catch (error) {
        console.error("Erro ao inserir no banco:", error);
        res.status(500).json({ success: false, message: "Erro interno no servidor." });
    }
});

// Rota de Listagem de policial, paginando com botao numerico//
router.get('/lista-geral', async (req, res) => {
    // Define quantos registros por página (ex: 10)
    const limite = 5;
    const pagina = parseInt(req.query.pagina) || 1;
    const offset = (pagina - 1) * limite;

    try {
        // 1. Busca o total de policiais para calcular as páginas
        const [totalRows] = await db.execute('SELECT COUNT(*) as total FROM usuarios');
        const totalRegistros = totalRows[0].total;
        const totalPaginas = Math.ceil(totalRegistros / limite);

        // 2. Busca apenas os policiais daquela página específica
        const [rows] = await db.execute(`
            SELECT u.id as usuario_id, u.nome_guerra, u.matricula, u.\`status-policia\` as status,
            COALESCE(SUM(bh.quantidade_horas), 0) as total_horas
            FROM usuarios u
            LEFT JOIN banco_horas_creditos bh ON u.id = bh.usuario_id
            GROUP BY u.id, u.nome_guerra, u.matricula, u.\`status-policia\`
            ORDER BY u.nome_guerra ASC
            LIMIT ? OFFSET ?
        `, [limite.toString(), offset.toString()]); // Multer/MySQL2 exigem strings ou números explícitos

        res.json({ 
            success: true, 
            lista: rows, 
            totalPaginas: totalPaginas, 
            paginaAtual: pagina 
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});


// ROTA: BUSCAR DETALHES DO BANCO DE HORAS POR USUÁRIO
router.get('/detalhes/:usuario_id', async (req, res) => {
    const { usuario_id } = req.params;

    try {
        const query = `
            SELECT id, tipo_apreensao, quantidade_horas, motivo, arquivo_pdf, data_registro 
            FROM banco_horas_creditos 
            WHERE usuario_id = ? 
            ORDER BY data_registro DESC`;
        
        const [rows] = await db.execute(query, [usuario_id]);

        res.json({ 
            success: true, 
            registros: rows 
        });
    } catch (error) {
        console.error("Erro ao buscar detalhes:", error);
        res.status(500).json({ success: false, message: "Erro ao carregar histórico." });
    }
});


// ROTA: SOLICITAR AFASTAMENTO POR BANCO DE HORAS
router.post('/solicitar-afastamento', async (req, res) => {
    const { usuario_id, data_folga, motivo } = req.body;
    try {
        const query = `
            INSERT INTO solicitacoes_afastamento 
            (usuario_id, data_pretendida, justificativa) 
            VALUES (?, ?, ?)`;
        
        await db.execute(query, [usuario_id, data_folga, motivo]);
        
        res.json({ success: true, message: "Pedido enviado para a mesa do Comandante." });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});


// ROTA: PARA NOTIFICAÇAO A CONTAR PEDIDOS PENDENTES PARA O COMANDANTE
router.get('/notificacoes-pendentes', async (req, res) => {
    try {
        // Busca contagem de pedidos que ainda não foram homologados
        const [rows] = await db.execute(
            'SELECT COUNT(*) as total FROM solicitacoes_afastamento WHERE status = "PENDENTE"'
        );
        res.json({ success: true, total: rows[0].total });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});


// ROTA: LISTAR TODAS AS SOLICITAÇÕES PARA O COMANDANTE
router.get('/solicitacoes/lista', async (req, res) => {
    try {
        const query = `
            SELECT s.*, u.nome_guerra, u.matricula 
            FROM solicitacoes_afastamento s
            JOIN usuarios u ON s.usuario_id = u.id
            WHERE s.status = 'PENDENTE'
            ORDER BY s.data_pedido ASC`;
        const [rows] = await db.execute(query);
        res.json({ success: true, lista: rows });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ROTA: HOMOLOGAR OU RECUSAR PEDIDO DO COMANDANTE
router.post('/solicitacoes/decidir', async (req, res) => {
    const { id, status } = req.body;
    try {
        await db.execute('UPDATE solicitacoes_afastamento SET status = ? WHERE id = ?', [status, id]);
        res.json({ success: true, message: `Pedido ${status.toLowerCase()} com sucesso.` });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;