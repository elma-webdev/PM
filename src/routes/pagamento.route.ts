import { Router } from 'express';
import { atualizarPagamento, buscarPagamentoPorId, gerarPagamentoReferencia, listarPagamentos } from '../controller/pagamento/pagamento.ts';


const paymentRouter = Router();

paymentRouter.post('/pagamentos', gerarPagamentoReferencia);
paymentRouter.get('/pagamentos', listarPagamentos);
paymentRouter.get('/pagamentos/:id', buscarPagamentoPorId);
paymentRouter.patch('/pagamentos/:id', atualizarPagamento);

export default paymentRouter;