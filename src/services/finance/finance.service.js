import { api } from '../api';

export const financeService = {
  getFinanceStudents: (queryString = '', options = {}) => {
    return api.get(`/api/finance/students${queryString}`, options);
  },
  
  getFinanceStats: (options = {}) => {
    return api.get("/api/finance/stats", options);
  },
  
  addPayment: (payload) => {
    return api.post("/api/finance/payment", payload);
  }
};
