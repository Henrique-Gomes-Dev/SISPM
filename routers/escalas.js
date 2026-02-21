const express = require('express');
const router = express.Router();
const db = require('../config/db');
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

// 1. ROTA: GERAR MATRIZ DA ESCALA MENSAL (CORRIGIDA)
// 1. ROTA: GERAR MATRIZ DA ESCALA MENSAL COM ALERTA DE AFASTAMENTO HOJE
router.get('/gerar-matriz', async (req, res) => {
    const { mes, ano } = req.query;
    const mesNum = parseInt(mes);
    const anoNum = parseInt(ano);

    try {
        // 1. Buscar todos os postos
        const [postos] = await db.execute('SELECT * FROM postos_servico');
        
        // Data de hoje para o Alerta de Reposição (Formato YYYY-MM-DD)
        const hojeLocal = new Date().toLocaleDateString('en-CA'); // Pega YYYY-MM-DD local

        const matriz = await Promise.all(postos.map(async (posto) => {
            const idsGuardas = JSON.parse(posto.guardas_fixos || "[]");

            const guardasNoPosto = await Promise.all(idsGuardas.map(async (idGuarda) => {
                // Buscar dados básicos do guarda
                const [uRows] = await db.execute(
                    'SELECT id, nome_guerra, nivel_acesso FROM usuarios WHERE id = ?', 
                    [idGuarda]
                );
                
                if (uRows.length === 0) return null;
                const guarda = uRows[0];

                // A. Buscar afastamentos para o MÊS INTEIRO (para a grade da escala)
                const dataInicioMes = `${anoNum}-${mesNum.toString().padStart(2, '0')}-01`;
                const dataFimMes = `${anoNum}-${mesNum.toString().padStart(2, '0')}-31`;

                const [afastamentos] = await db.execute(`
                    SELECT tipo_afastamento, data_inicio, data_fim 
                    FROM afastamentos 
                    WHERE usuario_id = ? 
                    AND (DATE(data_inicio) <= ? AND DATE(data_fim) >= ?)`, 
                    [guarda.id, dataFimMes, dataInicioMes]
                );

                // B. Verificar se o guarda está afastado EXATAMENTE HOJE (para o Alerta no Card)
                const [afastamentoHoje] = await db.execute(`
                    SELECT tipo_afastamento FROM afastamentos 
                    WHERE usuario_id = ? 
                    AND DATE(data_inicio) <= ? AND DATE(data_fim) >= ? 
                    LIMIT 1`, 
                    [guarda.id, hojeLocal, hojeLocal]
                );

                // Determinar a sigla atual (se houver afastamento hoje)
                const sigla_atual = afastamentoHoje.length > 0 ? 
                    (afastamentoHoje[0].tipo_afastamento === 'Férias' ? 'FER' : 
                     afastamentoHoje[0].tipo_afastamento === 'Atestado' ? 'ATS' : 'LIC') : "---";

                return {
                    id: guarda.id,
                    nome_guerra: guarda.nome_guerra,
                    sigla_atual: sigla_atual,
                    afastado_hoje: afastamentoHoje.length > 0, // Flag para o alerta no datalista.html
                    tipo_afastamento_hoje: afastamentoHoje.length > 0 ? afastamentoHoje[0].tipo_afastamento : null,
                    afastamentos: afastamentos.map(a => ({
                        tipo: a.tipo_afastamento,
                        sigla: a.tipo_afastamento === 'Férias' ? 'FER' : (a.tipo_afastamento === 'Atestado' ? 'ATS' : 'LIC'),
                        inicio: new Date(a.data_inicio).getUTCFullYear() + "-" + 
                                (new Date(a.data_inicio).getUTCMonth() + 1).toString().padStart(2, '0') + "-" + 
                                new Date(a.data_inicio).getUTCDate().toString().padStart(2, '0'),
                        fim: new Date(a.data_fim).getUTCFullYear() + "-" + 
                             (new Date(a.data_fim).getUTCMonth() + 1).toString().padStart(2, '0') + "-" + 
                             new Date(a.data_fim).getUTCDate().toString().padStart(2, '0')
                    }))
                };
            }));

            return {
                id: posto.id,
                nome_posto: posto.nome_posto,
                regime: posto.regime_padrao,
                guardas: guardasNoPosto.filter(g => g !== null)
            };
        }));

        res.json({ success: true, matriz });
    } catch (error) {
        console.error("Erro ao gerar matriz:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// 2. ROTA: REMANEJAMENTO DIRETO ENTRE POSTOS
router.post('/remanejamento-direto', async (req, res) => {
    const { guardaId, postoOrigemId, postoDestinoId } = req.body;
    
    if (!postoOrigemId || postoOrigemId === 'undefined') {
        return res.status(400).json({ success: false, message: "ID do posto de origem inválido." });
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [origemRows] = await connection.execute('SELECT guardas_fixos FROM postos_servico WHERE id = ?', [postoOrigemId]);
        if (origemRows.length === 0) throw new Error("Posto de origem não localizado.");

        let gOrigem = JSON.parse(origemRows[0].guardas_fixos || "[]");
        gOrigem = gOrigem.filter(id => id.toString() !== guardaId.toString());
        await connection.execute('UPDATE postos_servico SET guardas_fixos = ? WHERE id = ?', [JSON.stringify(gOrigem), postoOrigemId]);

        const [destinoRows] = await connection.execute('SELECT guardas_fixos FROM postos_servico WHERE id = ?', [postoDestinoId]);
        if (destinoRows.length === 0) throw new Error("Posto de destino não localizado.");

        let gDestino = JSON.parse(destinoRows[0].guardas_fixos || "[]");
        if (!gDestino.map(String).includes(guardaId.toString())) {
            gDestino.push(guardaId.toString());
        }
        await connection.execute('UPDATE postos_servico SET guardas_fixos = ? WHERE id = ?', [JSON.stringify(gDestino), postoDestinoId]);

        await connection.commit();
        res.json({ success: true });
    } catch (e) {
        await connection.rollback();
        res.status(500).json({ success: false, message: e.message });
    } finally { connection.release(); }
});

// 3. ROTA: REGISTRAR AFASTAMENTO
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