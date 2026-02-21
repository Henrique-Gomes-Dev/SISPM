const express = require('express');
const cors = require('cors');
const path = require('path');
const mysql = require('mysql2/promise'); // Adicione esta linha no topo
const db = require('./config/db');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'sua_chave_secreta_segura';

// 1. CONFIGURAÇÕES GLOBAIS E SEGURANÇA
app.use(cors({ origin: '*', methods: 'GET,HEAD,PUT,PATCH,POST,DELETE' }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 2. MIDDLEWARE DE AUTENTICAÇÃO CENTRALIZADO
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ message: 'Acesso negado.' });

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ message: 'Sessão expirada. Logar novamente.' });
        req.user = user;
        next();
    });
};

// 3. IMPORTAÇÃO DOS MÓDULOS (Pasta routers)
const authRoutes = require('./routers/auth');
const bancoHorasRoutes = require('./routers/bancoHoras');
const dashboardRoutes = require('./routers/dashboard');
const escalaRoutes = require('./routers/escalas');
const moradorRoutes = require('./routers/moradores');
const ocorrenciaRoutes = require('./routers/ocorrencias');
const utilsRoutes = require('./routers/utils');
const viaturaRoutes = require('./routers/viaturas');
const efetivoRoutes = require('./routers/efetivo');







// 4. REGISTRO DAS ROTAS DA API
// Rotas de entrada (Login/Cadastro)
app.use('/api/auth', authRoutes); 

// Rotas Protegidas (Exigem Token)
app.use('/api/banco-horas', authenticateToken, bancoHorasRoutes);
app.use('/api/estatisticas', authenticateToken, dashboardRoutes); // Mantido prefixo estatisticas para o front
app.use('/api/escalas', authenticateToken, escalaRoutes);
app.use('/api/moradores', authenticateToken, moradorRoutes);
app.use('/api/ocorrencias', authenticateToken, ocorrenciaRoutes);
app.use('/api/utils', authenticateToken, utilsRoutes);
app.use('/api/viaturas', authenticateToken, viaturaRoutes);
app.use('/api/efetivo', authenticateToken, efetivoRoutes);




// 5. NAVEGAÇÃO E PÁGINAS (Sistema SPA)
app.get(['/login.html', '/cadUsuario.html', '/'], (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.get('/pages/cadUsuario', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'cadUsuario.html')); 
});

// Middleware CATCH-ALL: Resolve o problema do F5 nas páginas internas
app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.includes('.')) return next();
    res.sendFile(path.join(__dirname, 'public', 'principal.html'));
});

// 6. INICIALIZAÇÃO
app.listen(port, () => {
    console.log(`====================================================`);
    console.log(`SISPM - Sistema Institucional de Segurança`);
    console.log(`Servidor rodando em: http://localhost:${port}`);
    console.log(`====================================================`);
});
