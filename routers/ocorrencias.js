const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../config/db'); // Conexión centralizada

// Configuración de Multer para anexos
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'public/uploads/'),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

// FUNCIÓNS AUXILIARES PARA IMPORTACIÓN (Movidas do server.js)
const cleanHeader = (header) => {
    if (typeof header !== 'string') return '';
    return header.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '').trim();
};

function mapFieldNameOcorrencia(csvFieldName) {
    const fieldMap = {
        'dataehora': 'data_hora_ocorrencia',
        'localizacao': 'localidade',
        'natureza': 'natureza',
        'nomedosuspeito': 'nome_suspeito',
        'cpfdosuspeito': 'cpf_suspeito',
        'narrativa': 'narrativa'
        // Engade aquí máis mapeos se o teu CSV ten outros nomes
    };
    const normalized = cleanHeader(csvFieldName);
    return fieldMap[normalized] || normalized;
}

// 1. ROTA: CADASTRO MANUAL COMPLETO
// 1. ROTA: CADASTRO MANUAL COMPLETO (REVISADA)
// 1. ROTA: CADASTRO MANUAL COMPLETO (FINAL CORRIGIDA)
router.post('/cadastrar', upload.fields([
    { name: 'imagem', maxCount: 1 },
    { name: 'arquivos_ocorrencia', maxCount: 10 }
]), async (req, res) => {
    try {
        const { 
            data_hora_ocorrencia, localidade, natureza, narrativa,
            nome_suspeito, data_nasc_suspeito, cpf_suspeito, nome_mae_suspeito,
            nome_vitima, data_nasc_vitima, cpf_vitima, nome_mae_vitima,
            equipe_frente_ocorrencia, chefe_equipe, motorista, patrulheiro1, patrulheiro2,
            equipe_apoio, composicao_apoio 
        } = req.body;

        const imagem = req.files['imagem'] ? req.files['imagem'][0].filename : null;
        const nomesArquivos = req.files['arquivos_ocorrencia'] ? req.files['arquivos_ocorrencia'].map(f => f.filename).join(', ') : null;

        // QUERY COM 21 COLUNAS EXATAS
        const query = `
            INSERT INTO ocorrencia (
                data_hora_ocorrencia, localidade, natureza, narrativa, imagem, arquivos,
                nome_suspeito, data_nasc_suspeito, cpf_suspeito, nome_mae_suspeito,
                nome_vitima, data_nasc_vitima, cpf_vitima, nome_mae_vitima,
                equipe_frente_ocorrencia, chefe_equipe, motorista, patrulheiro1, patrulheiro2,
                equipe_apoio, composicao_apoio 
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

        // ARRAY COM 21 VALORES NA ORDEM EXATA
        await db.execute(query, [
            data_hora_ocorrencia, localidade, natureza, narrativa, imagem, nomesArquivos,
            Array.isArray(nome_suspeito) ? nome_suspeito.join(', ') : (nome_suspeito || null),
            Array.isArray(data_nasc_suspeito) ? data_nasc_suspeito.join(', ') : (data_nasc_suspeito || null),
            Array.isArray(cpf_suspeito) ? cpf_suspeito.join(', ') : (cpf_suspeito || null),
            Array.isArray(nome_mae_suspeito) ? nome_mae_suspeito.join(', ') : (nome_mae_suspeito || null),
            Array.isArray(nome_vitima) ? nome_vitima.join(', ') : (nome_vitima || null),
            Array.isArray(data_nasc_vitima) ? data_nasc_vitima.join(', ') : (data_nasc_vitima || null),
            Array.isArray(cpf_vitima) ? cpf_vitima.join(', ') : (cpf_vitima || null),
            Array.isArray(nome_mae_vitima) ? nome_mae_vitima.join(', ') : (nome_mae_vitima || null),
            equipe_frente_ocorrencia || null,
            chefe_equipe || null,
            motorista || null,
            patrulheiro1 || null,
            patrulheiro2 || null,
            equipe_apoio || null,
            composicao_apoio || ''
        ]);

        res.status(201).json({ success: true, message: 'Ocorrência salva com sucesso!' });
    } catch (error) {
        console.error("ERRO NO SALVAMENTO:", error);
        res.status(500).json({ success: false, message: 'Erro ao salvar no banco: ' + error.message });
    }
});

// 2. ROTA: IMPORTAR OCORRENCIAS VIA CSV
router.post('/importar-csv', upload.single('arquivo'), async (req, res) => {
    if (!req.file) return res.status(400).json({ success: false, message: 'Ficheiro non enviado.' });

    const filePath = req.file.path;
    try {
        const fileContent = await fs.promises.readFile(filePath, 'utf8');
        const lines = fileContent.split('\n').filter(line => line.trim() !== '');
        let dadosParaInserir = [];

        lines.forEach((line, index) => {
            if (index === 0) return; // Pular cabeceira
            const parts = line.split(';');
            if (parts.length >= 2) {
                dadosParaInserir.push([parts[0].trim(), parts[1].trim()]); // Exemplo simplificado de mapeo
            }
        });

        if (dadosParaInserir.length > 0) {
            const query = `INSERT INTO ocorrencia (data_hora_ocorrencia, localidade, natureza, nome_suspeito, narrativa) VALUES ?`;
            await db.query(query, [dadosParaInserir]);
        }

        await fs.promises.unlink(filePath);
        res.json({ success: true, message: `${dadosParaInserir.length} rexistros importados.` });
    } catch (error) {
        if (fs.existsSync(filePath)) await fs.promises.unlink(filePath);
        res.status(500).json({ success: false, message: error.message });
    }
});

// 3. ROTA: BUSCA FILTRADA
router.get('/busca', async (req, res) => {
    const { tipoBusca, termoBusca } = req.query;
    try {
        const query = `SELECT * FROM ocorrencia WHERE ${tipoBusca} LIKE ? ORDER BY data_hora_ocorrencia DESC`;
        const [rows] = await db.execute(query, [`%${termoBusca}%`]);
        res.json({ success: true, ocorrencias: rows });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

// 4. ROTA: BUSCA POR ID (Detalles)
// ROTA: BUSCA POR ID (Detalhes)
router.get('/:id', async (req, res) => {
    try {
        const [rows] = await db.execute('SELECT * FROM ocorrencia WHERE id = ?', [req.params.id]);
        if (rows.length > 0) {
            // Retorna 'ocorrencia' no singular
            res.json({ success: true, ocorrencia: rows[0] }); 
        } else {
            res.status(404).json({ success: false, message: 'Ocorrência não encontrada' });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 5. ROTA: ELIMINAR
router.delete('/:id', async (req, res) => {
    try {
        await db.execute('DELETE FROM ocorrencia WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});


//ROTA NOVA PARA TRAZER RELATORIO POR MESES

// ROTA PARA RELATÓRIO ESTRATÉGICO MENSAL (DADOS REAIS)
router.get('/estatisticas/relatorio-completo', async (req, res) => {
    const { mes } = req.query;
    const ano = 2026; // Ano de referência do sistema

    try {
        let queryFiltro = '';
        let params = [];

        // Lógica para filtrar por mês específico ou Geral
        if (mes !== 'GERAL') {
            queryFiltro = 'WHERE MONTH(data_hora_ocorrencia) = ? AND YEAR(data_hora_ocorrencia) = ?';
            params = [mes, ano];
        } else {
            queryFiltro = 'WHERE YEAR(data_hora_ocorrencia) = ?';
            params = [ano];
        }

        // 1. Busca total de ocorrências
        const [totalRows] = await db.execute(`SELECT COUNT(*) as total FROM ocorrencia ${queryFiltro}`, params);

        // 2. Busca produtividade por natureza (para a tabela do PDF)
        const [naturezaRows] = await db.execute(`
            SELECT natureza, COUNT(*) as qtd 
            FROM ocorrencia 
            ${queryFiltro} 
            GROUP BY natureza 
            ORDER BY qtd DESC`, params);

        // 3. Simulação de Prisões e Apreensões (Caso não tenha colunas específicas, usamos filtros na narrativa)
        // Se você tiver colunas 'prisao' ou 'apreensao', substitua a lógica abaixo
        const [prodRows] = await db.execute(`
            SELECT 
                SUM(CASE WHEN narrativa LIKE '%prisão%' OR narrativa LIKE '%flagrante%' THEN 1 ELSE 0 END) as totalPrisoes,
                SUM(CASE WHEN narrativa LIKE '%apreensão%' OR narrativa LIKE '%apreendido%' THEN 1 ELSE 0 END) as totalApreensoes
            FROM ocorrencia ${queryFiltro}`, params);

        res.json({
            success: true,
            dados: {
                totalOcorrencias: totalRows[0].total || 0,
                totalPrisoes: prodRows[0].totalPrisoes || 0,
                totalApreensoes: prodRows[0].totalApreensoes || 0,
                naturezas: naturezaRows.map(n => [n.natureza, n.qtd]) // Formato para o autoTable
            }
        });

    } catch (error) {
        console.error("Erro na rota de estatísticas:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});


module.exports = router;