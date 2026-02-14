const express = require('express');
const router = express.Router();
const multer = require('multer');
const db = require('../config/db');
const PDFDocument = require('pdfkit');
const xlsx = require('xlsx');

// Configuração do Multer para fotos dos moradores
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'public/uploads/'),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

// 1. ROTA: CADASTRAR MORADOR
router.post('/cadastrar', upload.single('imagen'), async (req, res) => {
    const { nomeCompleto, cpf, vulgo, antecedentes, vicios, nomeMae, rg, endereco, naturalidade, informacao, beneficio, registropop, registropsocial, entradacaps } = req.body;
    const imagen = req.file ? req.file.filename : null;

    if (!nomeCompleto || !cpf) {
        return res.status(400).json({ success: false, message: 'Nome completo e CPF são obrigatórios.' });
    }

    try {
        const query = `
            INSERT INTO morador_rua (
                nomeCompleto, vulgo, antecedentes, vicios, nome_mae, cpf, rg, endereco, naturalidade, informacao,
                beneficio, registropop, registropsocial, entradacaps, imagen
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
            
        await db.execute(query, [
            nomeCompleto, vulgo || null, antecedentes || null, vicios || null, nomeMae || null,
            cpf, rg || null, endereco || null, naturalidade || null, informacao || '',
            beneficio || '', registropop || '', registropsocial || '', entradacaps || null, imagen
        ]);

        res.status(201).json({ success: true, message: 'Morador cadastrado com sucesso!' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 2. ROTA: BUSCA DE MORADORES (LUPA)
router.get('/busca', async (req, res) => {
    const { tipoBusca, termoBusca } = req.query;
    try {
        const query = `SELECT id, nomeCompleto, cpf, vulgo, imagen FROM morador_rua WHERE ${tipoBusca} LIKE ?`;
        const [rows] = await db.execute(query, [`%${termoBusca}%`]);
        res.json({ success: true, moradores: rows });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro na busca.' });
    }
});

// 2. ROTA: EXPORTAR PARA EXCEL
router.get('/exportar/excel', async (req, res) => {
    try {
        const [rows] = await db.execute('SELECT * FROM morador_rua');
        const worksheet = xlsx.utils.json_to_sheet(rows);
        const workbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(workbook, worksheet, 'Moradores');
        const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="moradores.xlsx"');
        res.send(buffer);
    } catch (error) {
        res.status(500).send('Erro ao gerar Excel');
    }
});

// 3. ROTA: EXPORTAR PARA PDF
router.get('/exportar/pdf', async (req, res) => {
    try {
        const [rows] = await db.execute('SELECT * FROM morador_rua');
        const doc = new PDFDocument();
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename="moradores.pdf"');
        doc.pipe(res);
        doc.fontSize(16).text('Relatório de Moradores - SISPM', { align: 'center' });
        rows.forEach(m => {
            doc.moveDown().fontSize(12).text(`Nome: ${m.nomeCompleto} - CPF: ${m.cpf}`);
        });
        doc.end();
    } catch (error) {
        res.status(500).send('Erro ao gerar PDF');
    }
});

// 4. ROTA: EXPORTAR PARA CSV
router.get('/exportar/csv', async (req, res) => {
    try {
        const [rows] = await db.execute('SELECT * FROM morador_rua');
        const header = Object.keys(rows[0]).join(';') + '\n';
        const csv = rows.map(r => Object.values(r).join(';')).join('\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="moradores.csv"');
        res.send('\ufeff' + header + csv);
    } catch (error) {
        res.status(500).send('Erro ao gerar CSV');
    }
});

module.exports = router;