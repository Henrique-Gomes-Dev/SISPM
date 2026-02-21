const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db'); // Importa o pool que criamos acima
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || 'sua_chave_secreta_segura';

// ROTA: LOGIN
router.post('/login', async (req, res) => {
    const { username, password, tipoAcesso } = req.body;
    try {
        const [rows] = await db.execute(
            'SELECT * FROM usuarios WHERE email = ? OR cpf = ? OR matricula = ? OR nome_guerra = ?',
            [username, username, username, username]
        );

        if (rows.length === 0) return res.status(401).json({ success: false, message: 'Usuário não encontrado.' });

        const user = rows[0];
        const isMatch = await bcrypt.compare(password, String(user.senha));

        if (!isMatch) return res.status(401).json({ success: false, message: 'Senha incorreta.' });
        
        if (tipoAcesso && user.nivel_acesso !== tipoAcesso) {
            return res.status(403).json({ success: false, message: `Nível incorreto. Seu nível é: ${user.nivel_acesso}.` });
        }

        const token = jwt.sign(
            { id: user.id, username: user.email, nivelAcesso: user.nivel_acesso },
            JWT_SECRET,
            { expiresIn: '365d' } // Definido para não expirar rápido
        );

        res.json({
            success: true,
            token,
            user: { id: user.id, nomeGuerra: user.nome_guerra, nivelAcesso: user.nivel_acesso }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro no servidor.' });
    }
});

// ROTA: CADASTRO DE USUÁRIO
router.post('/cadastrar', async (req, res) => {
    const { nomeCompleto, nomeGuerra, cpf, email, matricula, senha, nivelAcesso } = req.body;
    try {
        const salt = await bcrypt.genSalt(10);
        const senhaHash = await bcrypt.hash(senha, salt);

        const query = 'INSERT INTO usuarios (nome_completo, nome_guerra, cpf, email, matricula, senha, nivel_acesso) VALUES (?, ?, ?, ?, ?, ?, ?)';
        await db.execute(query, [nomeCompleto, nomeGuerra, cpf, email, matricula, senhaHash, nivelAcesso || 'Operacional']);

        res.status(201).json({ success: true, message: 'Usuário cadastrado!' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ROTA: PERFIL
router.get('/profile', async (req, res) => {
    try {
        const [rows] = await db.execute(
            'SELECT id, nome_completo, nome_guerra, email, matricula, nivel_acesso FROM usuarios WHERE id = ?',
            [req.user.id] // req.user virá do middleware que deixaremos no server.js
        );
        res.json({ success: true, user: rows[0] });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

module.exports = router;