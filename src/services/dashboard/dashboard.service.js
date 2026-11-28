import { api } from '../api';

export const dashboardService = {
  getStats: (options = {}) => {
    return api.get("/api/dashboard/stats", options);
  }
};
