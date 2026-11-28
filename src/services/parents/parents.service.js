import { api } from '../api';

export const parentsService = {
  getParents: (queryString = '', options = {}) => {
    return api.get(`/api/parents${queryString}`, options);
  },
  
  createParent: (payload) => {
    return api.post("/api/parents", payload);
  },
  
  updateParent: (parentId, payload) => {
    return api.put(`/api/parents/${parentId}`, payload);
  },
  
  deleteParent: (parentId) => {
    return api.delete(`/api/parents/${parentId}`);
  },
  
  exportParents: () => {
    return api.get("/api/parents/export");
  },
  
  importParents: (formData) => {
    return api.post("/api/parents/import", formData);
  },
  
  downloadTemplate: () => {
    return api.get("/api/parents/template");
  },

  resetPassword: (parentId, type = 'default') => {
    return api.post(`/api/parents/${parentId}/reset-password`, { type });
  }
};

