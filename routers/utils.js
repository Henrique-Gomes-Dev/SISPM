const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const db = require('../config/db'); // Usando o pool centralizado

// 1. ROTA: LISTAR NATUREZAS DE OCORRÊNCIA
// Usada para preencher os selects nos formulários de cadastro
router.get('/naturezas', async (req, res) => {
    try {
        // Busca os nomes diretamente da tabela mostrada no seu print
        const [rows] = await db.execute('SELECT nome_natureza FROM natureza_ocorrencia ORDER BY nome_natureza ASC');
        res.json({ success: true, naturezas: rows });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 2. ROTA: FORNECER GEOJSON DOS BAIRROS (MAPA)
// Fundamental para o funcionamento da inteligência geográfica do sistema
router.get('/bairros/geojson', (req, res) => {
    const filePath = path.join(__dirname, '../public', 'bairros_juazeiro.geojson');
    
    if (fs.existsSync(filePath)) {
        res.sendFile(filePath);
    } else {
        res.status(404).json({ 
            type: 'FeatureCollection', 
            features: [],
            message: 'Arquivo GeoJSON de bairros não encontrado.'
        });
    }
});

module.exports = router;