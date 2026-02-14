const express = require('express');
const router = express.Router();
const db = require('../config/db'); // Importa a conexão centralizada



// ROTA PARA CADASTRAR POSTO DE SERVIÇO
const multer = require('multer');
const upload = multer({ dest: 'public/uploads/' });

// ROTA: CADASTRAR POSTO DE SERVIÇO
router.post('/cadastro', upload.single('foto_posto'), async (req, res) => {
    const { nome_posto, cep, endereco, guardas_vinculados, turno_referencia, inspetor_responsavel, nome_responsavel, contato_responsavel } = req.body;
    const foto = req.file ? req.file.filename : null;

    try {
        const query = `
            INSERT INTO postos_servico 
            (nome_posto, cep, endereco, foto_posto, guardas_fixos, regime_padrao, inspetor_responsavel, nome_responsavel, contato_responsavel) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        
        await db.execute(query, [
            nome_posto, cep, endereco, foto, guardas_vinculados, 
            turno_referencia, inspetor_responsavel, nome_responsavel, contato_responsavel
        ]);

        res.json({ success: true, message: "Posto registrado com sucesso!" });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// 1. ROTA: GERAR MATRIZ DA ESCALA MENSAL
// ROTA: GERAR MATRIZ DA ESCALA (Bloco Completo Corrigido)
router.get('/gerar-matriz', async (req, res) => {
    const { mes, ano } = req.query;
    if (!mes || !ano) return res.status(400).json({ success: false, message: "Mês e ano são obrigatórios." });

    try {
        const [postos] = await db.execute('SELECT * FROM postos_servico');
        const [usuarios] = await db.execute('SELECT id, nome_guerra, matricula FROM usuarios');

        const dataInicioMes = `${ano}-${mes.toString().padStart(2, '0')}-01`;
        const dataFimMes = `${ano}-${mes.toString().padStart(2, '0')}-31`;

        const matriz = await Promise.all(postos.map(async (posto) => {
            // Garante que o JSON de guardas seja válido
            let idsGuardas = [];
            try {
                idsGuardas = typeof posto.guardas_fixos === 'string' ? JSON.parse(posto.guardas_fixos || "[]") : (posto.guardas_fixos || []);
            } catch (e) { idsGuardas = []; }
            
            const guardasNoPosto = await Promise.all(idsGuardas.map(async (idGuarda) => {
                // CORREÇÃO CRÍTICA: Compara os IDs forçando string para evitar o erro "undefined"
                const guarda = usuarios.find(u => u.id.toString() === idGuarda.toString());
                
                if (!guarda) return null;

                const [afastamentos] = await db.execute(`
                    SELECT tipo_afastamento, data_inicio, data_fim 
                    FROM afastamentos 
                    WHERE usuario_id = ? 
                    AND (
                        (data_inicio BETWEEN ? AND ?) OR 
                        (data_fim BETWEEN ? AND ?) OR 
                        (data_inicio <= ? AND data_fim >= ?)
                    )`, 
                    [guarda.id, dataInicioMes, dataFimMes, dataInicioMes, dataFimMes, dataInicioMes, dataFimMes]
                );

                return {
                    id: guarda.id,
                    nome_guerra: guarda.nome_guerra || "N/A", // Evita o texto 'undefined' na tela
                    afastamentos: afastamentos.map(a => ({
                        tipo: a.tipo_afastamento,
                        inicio: a.data_inicio,
                        fim: a.data_fim,
                        sigla: a.tipo_afastamento === 'Férias' ? 'FER' : 
                               a.tipo_afastamento === 'Atestado' ? 'ATS' : 
                               a.tipo_afastamento === 'Licença' ? 'LIC' : 'AFA'
                    }))
                };
            }));

            return {
                id_posto: posto.id,
                nome_posto: posto.nome_posto,
                regime: posto.regime_padrao,
                // Filtra nulos para não quebrar o mapa no frontend
                guardas: guardasNoPosto.filter(g => g !== null)
            };
        }));

        res.json({ success: true, matriz });

    } catch (error) {
        console.error("Erro ao gerar matriz:", error);
        res.status(500).json({ success: false, message: "Erro ao processar escala: " + error.message });
    }
});

// 2. ROTA: REMANEJAMENTO DIRETO ENTRE POSTOS
router.post('/remanejamento-direto', async (req, res) => {
    const { guardaId, postoOrigemId, postoDestinoId } = req.body;
    const connection = await db.getConnection(); // Para transação segura
    try {
        await connection.beginTransaction();
        
        const [origem] = await connection.execute('SELECT guardas_fixos FROM postos_servico WHERE id = ?', [postoOrigemId]);
        let gOrigem = JSON.parse(origem[0].guardas_fixos || "[]");
        gOrigem = gOrigem.filter(id => id.toString() !== guardaId.toString());
        await connection.execute('UPDATE postos_servico SET guardas_fixos = ? WHERE id = ?', [JSON.stringify(gOrigem), postoOrigemId]);

        const [destino] = await connection.execute('SELECT guardas_fixos FROM postos_servico WHERE id = ?', [postoDestinoId]);
        let gDestino = JSON.parse(destino[0].guardas_fixos || "[]");
        if (!gDestino.includes(guardaId)) gDestino.push(guardaId);
        await connection.execute('UPDATE postos_servico SET guardas_fixos = ? WHERE id = ?', [JSON.stringify(gDestino), postoDestinoId]);

        await connection.commit();
        res.json({ success: true });
    } catch (e) {
        await connection.rollback();
        res.status(500).json({ success: false, message: e.message });
    } finally { connection.release(); }
});

// 3. ROTA: REGISTRAR AFASTAMENTO (FER, CON, ATS)
router.post('/afastamentos/cadastro', async (req, res) => {
    const { usuario_id, tipo_afastamento, data_inicio, data_fim } = req.body;
    try {
        const query = 'INSERT INTO afastamentos (usuario_id, tipo_afastamento, data_inicio, data_fim) VALUES (?, ?, ?, ?)';
        await db.execute(query, [usuario_id, tipo_afastamento, data_inicio, data_fim]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;