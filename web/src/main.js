// Frontend bundle entry. The data-layer scripts set window.appDB, window.syncEngine
// and window.liveClient, which the inline script in index.html uses; order matters.
import './db.js';
import './sync.js';
import './live.js';

import { createRouter } from './router.js';

window.createAppRouter = createRouter;

import { renderCardsList } from './components/CardsList.js';

window.renderCardsList = renderCardsList;

import { summarizePayments } from './payments.js';
import { renderPaymentMethods } from './components/PaymentMethods.js';

window.summarizePayments = summarizePayments;
window.renderPaymentMethods = renderPaymentMethods;
