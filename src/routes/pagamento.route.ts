import { Router } from 'express';
import { buscarPagamentoPorId, confirmarPagamentoReferencia, gerarPagamentoReferencia, listarPagamentos } from '../controller/pagamento/pagamento.ts';


const paymentRouter = Router();

paymentRouter.post('/pagamentos', gerarPagamentoReferencia);
paymentRouter.get('/pagamentos', listarPagamentos);
paymentRouter.get('/pagamentos/:id', buscarPagamentoPorId);
paymentRouter.put('/pagamentos/:id', confirmarPagamentoReferencia);

export default paymentRouter;