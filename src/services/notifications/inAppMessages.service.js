import { api } from '../api';

export const inAppMessagesService = {
  list: (queryString = '') => {
    return api.get(`/api/in-app-messages${queryString}`);
  },

  create: (payload) => {
    return api.post('/api/in-app-messages', payload);
  },

  update: (id, payload) => {
    if (payload instanceof FormData) {
      payload.append('_method', 'PUT');
      return api.post(`/api/in-app-messages/${id}`, payload);
    }
    return api.put(`/api/in-app-messages/${id}`, payload);
  },

  toggleStatus: (id, status = null, dispatchNow = false) => {
    return api.post(`/api/in-app-messages/${id}/toggle-status`, {
      ...(status ? { status } : {}),
      dispatch_now: dispatchNow,
    });
  },

  dispatchFirebase: (id) => {
    return api.post(`/api/in-app-messages/${id}/dispatch`, {});
  },

  remove: (id) => {
    return api.delete(`/api/in-app-messages/${id}`);
  },
};
