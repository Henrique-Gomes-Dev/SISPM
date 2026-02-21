const express = require('express');
const router = express.Router();
const db = require('../config/db'); // Utiliza o pool de conexões centralizado

// 1. Ocorrências por Período (Gráfico de Linha/Barra)
router.get('/ocorrencias/periodo', async (req, res) => {
    const { periodo = 'Dia' } = req.query;
    try {
        let query = '';
        let labels = [];

        switch (periodo) {
            case 'Ano':
                query = `SELECT DATE_FORMAT(data_hora_ocorrencia, '%Y-%m') as label, COUNT(*) as total 
                         FROM ocorrencia WHERE data_hora_ocorrencia >= CURDATE() - INTERVAL 1 YEAR
                         GROUP BY label ORDER BY label;`;
                break;
            case 'Semana':
                query = `SELECT DATE_FORMAT(data_hora_ocorrencia, '%Y-%m-%d') as label, COUNT(*) as total 
                         FROM ocorrencia WHERE data_hora_ocorrencia >= CURDATE() - INTERVAL 7 DAY 
                         GROUP BY label ORDER BY label;`;
                break;
            case 'Mês':
                query = `SELECT DATE_FORMAT(data_hora_ocorrencia, '%Y-%m-%d') as label, COUNT(*) as total 
                         FROM ocorrencia WHERE data_hora_ocorrencia >= CURDATE() - INTERVAL 30 DAY 
                         GROUP BY label ORDER BY label;`;
                break;
            case 'Dia':
            default:
                query = `SELECT HOUR(data_hora_ocorrencia) as label, COUNT(*) as total 
                         FROM ocorrencia WHERE DATE(data_hora_ocorrencia) = CURDATE() 
                         GROUP BY label ORDER BY label;`;
                labels = Array.from({ length: 24 }, (_, i) => `${i}h`);
                break;
        }

        const [rows] = await db.execute(query);
        let dataMap = {};
        rows.forEach(row => { dataMap[row.label] = row.total; });

        let finalLabels = (periodo === 'Dia') ? labels : rows.map(r => r.label);
        let resultData = (periodo === 'Dia') 
            ? finalLabels.map((l, i) => dataMap[i] || 0)
            : rows.map(r => r.total); 

        res.json({ success: true, labels: finalLabels, data: resultData });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 2. Ocorrências por Tipo/Natureza (Gráfico de Rosca)
router.get('/ocorrencias/tipo', async (req, res) => {
    try {
        const query = `
            SELECT natureza AS label, COUNT(*) AS total 
            FROM ocorrencia WHERE natureza IS NOT NULL AND natureza != ''
            GROUP BY natureza ORDER BY total DESC;`;
        const [rows] = await db.execute(query);
        res.json({ 
            success: true, 
            labels: rows.map(r => r.label), 
            data: rows.map(r => parseInt(r.total) || 0) 
        });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

// 3. Produtividade por Equipe (Ranking Top 10)
router.get('/ocorrencias/equipe', async (req, res) => {
    try {
        const query = `
            SELECT UPPER(TRIM(equipe_frente_ocorrencia)) AS label, COUNT(*) AS total 
            FROM ocorrencia 
            WHERE equipe_frente_ocorrencia IS NOT NULL AND equipe_frente_ocorrencia != ''
            GROUP BY label ORDER BY total DESC LIMIT 10;`;
        const [rows] = await db.execute(query);
        res.json({ 
            success: true, 
            labels: rows.map(r => r.label), 
            data: rows.map(r => parseInt(r.total) || 0) 
        });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

// 4. Comparativo Mensal (Ano Atual vs. Ano Anterior)
router.get('/ocorrencias/comparativo-mensal', async (req, res) => {
    try {
        const currentYear = new Date().getFullYear();
        const previousYear = currentYear - 1;
        const query = `
            SELECT MONTH(data_hora_ocorrencia) as mes, YEAR(data_hora_ocorrencia) as ano, COUNT(*) as total
            FROM ocorrencia WHERE YEAR(data_hora_ocorrencia) IN (?, ?)
            GROUP BY mes, ano ORDER BY ano, mes;`;
        
        const [rows] = await db.execute(query, [currentYear, previousYear]);
        const currentYearData = Array(12).fill(0);
        const previousYearData = Array(12).fill(0);

        rows.forEach(row => {
            if (row.ano === currentYear) currentYearData[row.mes - 1] = parseInt(row.total);
            else if (row.ano === previousYear) previousYearData[row.mes - 1] = parseInt(row.total);
        });

        res.json({ success: true, data: { currentYear: currentYearData, previousYear: previousYearData } });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

// Localize a Rota 5 no seu arquivo dashboard.js
router.get('/status-hoje', async (req, res) => {
    try {
        const [hojeRows] = await db.execute('SELECT COUNT(*) AS total FROM ocorrencia WHERE DATE(data_hora_ocorrencia) = CURDATE()');
        const [ontemRows] = await db.execute('SELECT COUNT(*) AS total FROM ocorrencia WHERE DATE(data_hora_ocorrencia) = CURDATE() - INTERVAL 1 DAY');
        
        const totalHoje = hojeRows[0].total || 0;
        const totalOntem = ontemRows[0].total || 0;
        let comparacao = totalHoje > totalOntem ? `+${totalHoje - totalOntem} que ontem` : `${totalOntem - totalHoje} a menos que ontem`;

        // ADICIONE 'success: true' para o front-end reconhecer a resposta
        res.json({ 
            success: true, 
            total: totalHoje, 
            comparacao: comparacao 
        });
    } catch (error) {
        res.status(500).json({ success: false, total: 0, comparacao: 'Erro ao carregar' });
    }
});

module.exports = router;