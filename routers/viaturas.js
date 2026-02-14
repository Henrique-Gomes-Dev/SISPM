const express = require('express');
const router = express.Router();
const multer = require('multer');
const db = require('../config/db'); // Importa o pool centralizado

// Configuração do Multer para fotos das viaturas
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'public/uploads/'),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

// 1. ROTA: STATUS DO DASHBOARD (Indicadores do Topo)
router.get('/status', async (req, res) => {
    try {
        // 1 = Ativa, 0 = Inativa
        const [rowsTotal] = await db.execute(
            "SELECT COUNT(*) as total FROM viaturas_mps WHERE `status-viatura` = 1"
        );
        const [rowsPatrulha] = await db.execute(
            "SELECT COUNT(*) as patrulha FROM viaturas_mps WHERE `status-viatura` = 1 AND em_patrulha = 1"
        );
        
        res.json({
            total: rowsTotal[0].total,
            em_patrulha: rowsPatrulha[0].patrulha
        });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao buscar status das viaturas' });
    }
});

// 2. ROTA: LISTAGEM COMPLETA (Tabela de Gestão)
router.get('/', async (req, res) => {
    try {
        const [rows] = await db.execute(
            'SELECT * FROM viaturas_mps ORDER BY `status-viatura` DESC, marca, modelo'
        );
        res.json({ success: true, viaturas: rows });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao buscar viaturas.' });
    }
});

// 3. ROTA: CADASTRAR VIATURA OU MP
router.post('/cadastrar', upload.single('imagem'), async (req, res) => {
    let { data_hora_registro, marca, modelo, fabricante, chassi, placa, grupo_responsavel } = req.body;
    const imagem = req.file ? req.file.filename : null;

    if (data_hora_registro) {
        data_hora_registro = data_hora_registro.replace('T', ' ') + ':00'; // Formato MySQL
    }

    try {
        // Verifica duplicidade
        const [existing] = await db.execute(
            'SELECT id FROM viaturas_mps WHERE chassi = ? OR placa = ? LIMIT 1', 
            [chassi, placa]
        );

        if (existing.length > 0) {
            return res.status(409).json({ success: false, message: 'Veículo já cadastrado.' });
        }

        const query = `
            INSERT INTO viaturas_mps (imagem, data_hora_registro, marca, modelo, fabricante, chassi, placa, grupo_responsavel)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
            
        await db.execute(query, [imagem, data_hora_registro, marca, modelo, fabricante, chassi, placa, grupo_responsavel]);
        res.status(201).json({ success: true, message: 'Viatura cadastrada com sucesso!' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 4. ROTA: ATUALIZAR STATUS DE PATRULHA (Check-in/Out)
router.patch('/:id/patrulha', async (req, res) => {
    const { patrulha } = req.body; // 1 para patrulhando, 0 para base
    try {
        const [result] = await db.execute(
            'UPDATE viaturas_mps SET em_patrulha = ? WHERE id = ? AND `status-viatura` = 1',
            [patrulha, req.params.id]
        );
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Viatura inativa ou não encontrada.' });
        }
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

// 5. ROTA: ATUALIZAR STATUS OPERACIONAL (Ativa/Inativa)
router.patch('/:id/status', async (req, res) => {
    const { status } = req.body;
    try {
        const query = status == 1 
            ? 'UPDATE viaturas_mps SET `status-viatura` = ? WHERE id = ?'
            : 'UPDATE viaturas_mps SET `status-viatura` = ?, em_patrulha = 0 WHERE id = ?';
            
        await db.execute(query, status == 1 ? [status, req.params.id] : [status, req.params.id]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

module.exports = router;