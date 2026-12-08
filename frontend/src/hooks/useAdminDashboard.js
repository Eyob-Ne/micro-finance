
import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios.js';
import toast from 'react-hot-toast';

export default function useAdminDashboard() {
  const [dashboardStats, setDashboardStats] = useState({});
  const [isLoading, setIsLoading] = useState(true);

  const refreshDashboard = useCallback(async () => {
    setIsLoading(true);

    try {
      const { data: responseData } = await api.get(
        '/reports/dashboard'
      );

      setDashboardStats(responseData || {});
    } catch (error) {
      console.error(
        'DASHBOARD ERROR:',
        error.response?.data || error
      );

      toast.error('Failed to load dashboard statistics');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshDashboard();
  }, [refreshDashboard]);

  return {
    dashboardStats,
    isLoading,
    refreshDashboard,
  };
}
