import React, { useState, useEffect } from "react";
import { 
  Users, 
  Search, 
  Calendar, 
  DollarSign, 
  ArrowUpRight, 
  ArrowDownRight, 
  Clock, 
  CheckCircle2, 
  AlertTriangle, 
  HelpCircle,
  Eye,
  Store,
  RefreshCw
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { id } from "date-fns/locale";
import useAutoRefresh from "../../hooks/useAutoRefresh";
import Pagination from "../../components/Pagination";
import DateShortcutButtons from "../../components/DateShortcutButtons";

const CashierSessions = () => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [itemsPerPage, setItemsPerPage] = useState(15);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 15
  });

  const fetchSessions = async (page = 1, silent = false, perPage = itemsPerPage) => {
    if (!silent) setLoading(true);
    try {
      const params = { page, per_page: perPage };
      if (statusFilter && statusFilter !== "all") params.status = statusFilter;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;

      const response = await api.get("/cashier-sessions", { params });
      const resData = response.data;
      setSessions(resData.data || []);
      setPagination({
        current_page: resData.current_page || 1,
        last_page: resData.last_page || 1,
        total: resData.total || 0,
        per_page: resData.per_page || perPage
      });
    } catch (error) {
      console.error("Error fetching cashier sessions:", error);
      toast.error("Gagal memuat data sesi kasir");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchSessions(1);
  }, [statusFilter, startDate, endDate]);

  useAutoRefresh(() => fetchSessions(pagination.current_page || 1, true, itemsPerPage), 15000);

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount || 0);
  };

  const formatDateTime = (dateString) => {
    if (!dateString) return "-";
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  };

  const filteredSessions = sessions.filter((s) => {
    const name = s.user_name || s.user?.name || "";
    const email = s.user_email || s.user?.email || "";
    const q = searchQuery.toLowerCase();
    return name.toLowerCase().includes(q) || email.toLowerCase().includes(q) || String(s.id).includes(q);
  });

  const activeCount = sessions.filter((s) => s.status === "open").length;

  return (
    <div className="animate-fade-in" style={{ paddingBottom: "3rem", color: "var(--text-main)" }}>
      {/* Header */}
      <div style={{ marginBottom: "24px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <h1 style={{ fontSize: "24px", fontWeight: "bold", margin: "0 0 8px 0", display: "flex", alignItems: "center", gap: "10px", color: "var(--text-main)" }}>
            <Store size={28} style={{ color: "var(--accent)" }} />
            Monitoring Sesi Kasir
          </h1>
          <p style={{ color: "var(--text-muted)", margin: 0 }}>
            Pantau kasir yang sedang online/melayani dan riwayat tutup transaksi (closing shift).
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ 
            display: "flex", 
            alignItems: "center", 
            gap: "8px", 
            padding: "8px 16px", 
            borderRadius: "12px", 
            background: activeCount > 0 ? "rgba(16, 185, 129, 0.15)" : "var(--bg-panel)", 
            border: activeCount > 0 ? "1px solid rgba(16, 185, 129, 0.3)" : "1px solid var(--border)"
          }}>
            <span style={{ 
              width: "10px", 
              height: "10px", 
              borderRadius: "50%", 
              backgroundColor: activeCount > 0 ? "#10b981" : "var(--text-muted)",
              boxShadow: activeCount > 0 ? "0 0 8px #10b981" : "none"
            }} />
            <span style={{ fontSize: "14px", fontWeight: "600", color: activeCount > 0 ? "#10b981" : "var(--text-muted)" }}>
              {activeCount} Kasir Sedang Online
            </span>
          </div>
        </div>
      </div>

      {/* Filter Card */}
      <div className="glass" style={{
        backgroundColor: "var(--bg-panel)",
        borderRadius: "16px",
        padding: "1.5rem",
        marginBottom: "2rem",
        border: "1px solid var(--border)",
        boxShadow: "var(--shadow-sm)",
        position: "relative",
        zIndex: 50
      }}>
        {/* Status Tabs */}
        <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setStatusFilter("")}
            className="hover-scale"
            style={{
              padding: "8px 16px",
              borderRadius: "10px",
              fontSize: "14px",
              fontWeight: statusFilter === "" ? "600" : "500",
              backgroundColor: statusFilter === "" ? "var(--accent)" : "var(--bg-hover)",
              color: statusFilter === "" ? "#ffffff" : "var(--text-main)",
              border: statusFilter === "" ? "1px solid var(--accent)" : "1px solid var(--border)",
              cursor: "pointer"
            }}
          >
            Semua Status Sesi
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("open")}
            className="hover-scale"
            style={{
              padding: "8px 16px",
              borderRadius: "10px",
              fontSize: "14px",
              fontWeight: statusFilter === "open" ? "600" : "500",
              backgroundColor: statusFilter === "open" ? "rgba(16, 185, 129, 0.2)" : "var(--bg-hover)",
              color: statusFilter === "open" ? "#10b981" : "var(--text-main)",
              border: statusFilter === "open" ? "1px solid #10b981" : "1px solid var(--border)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px"
            }}
          >
            <span style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#10b981" }} />
            Sedang Online (Belum Tutup)
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("closed")}
            className="hover-scale"
            style={{
              padding: "8px 16px",
              borderRadius: "10px",
              fontSize: "14px",
              fontWeight: statusFilter === "closed" ? "600" : "500",
              backgroundColor: statusFilter === "closed" ? "var(--accent)" : "var(--bg-hover)",
              color: statusFilter === "closed" ? "#ffffff" : "var(--text-main)",
              border: statusFilter === "closed" ? "1px solid var(--accent)" : "1px solid var(--border)",
              cursor: "pointer"
            }}
          >
            Selesai (Sudah Tutup)
          </button>
        </div>

        {/* Date and Search Filter Row */}
        <div style={{ display: "flex", gap: "16px", alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ flex: "1", minWidth: "180px" }}>
            <label style={{ display: "block", marginBottom: "8px", color: "var(--text-main)", fontSize: "14px", fontWeight: "500" }}>Tanggal Mulai</label>
            <div style={{ position: "relative", display: "flex" }}>
              <Calendar size={18} style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", zIndex: 2 }} />
              <DatePicker
                selected={startDate ? new Date(startDate) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split("T")[0];
                    setStartDate(localDate);
                  } else {
                    setStartDate("");
                  }
                }}
                dateFormat="dd/MM/yyyy"
                locale={id}
                isClearable
                placeholderText="Pilih tanggal mulai..."
                className="premium-input"
                wrapperClassName="w-full"
                popperPlacement="bottom-start"
              />
            </div>
          </div>

          <div style={{ flex: "1", minWidth: "180px" }}>
            <label style={{ display: "block", marginBottom: "8px", color: "var(--text-main)", fontSize: "14px", fontWeight: "500" }}>Tanggal Akhir</label>
            <div style={{ position: "relative", display: "flex" }}>
              <Calendar size={18} style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", zIndex: 2 }} />
              <DatePicker
                selected={endDate ? new Date(endDate) : null}
                onChange={(date) => {
                  if (date) {
                    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split("T")[0];
                    setEndDate(localDate);
                  } else {
                    setEndDate("");
                  }
                }}
                dateFormat="dd/MM/yyyy"
                locale={id}
                isClearable
                placeholderText="Pilih tanggal akhir..."
                className="premium-input"
                wrapperClassName="w-full"
                popperPlacement="bottom-start"
              />
            </div>
          </div>

          <div style={{ flex: "1.5", minWidth: "240px" }}>
            <label style={{ display: "block", marginBottom: "8px", color: "var(--text-main)", fontSize: "14px", fontWeight: "500" }}>Cari Kasir</label>
            <div style={{ position: "relative", display: "flex" }}>
              <Search size={18} style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", zIndex: 2 }} />
              <input
                type="text"
                placeholder="Cari nama kasir atau email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="premium-input"
                style={{ width: "100%", paddingLeft: "40px", height: "42px" }}
              />
            </div>
          </div>
        </div>

        <DateShortcutButtons 
          startDate={startDate} 
          endDate={endDate} 
          onSelectRange={(start, end) => {
            setStartDate(start);
            setEndDate(end);
          }} 
        />
      </div>

      {/* Table Card */}
      <div className="table-card">
        <Pagination 
          position="top"
          currentPage={pagination.current_page} 
          totalItems={pagination.total} 
          itemsPerPage={itemsPerPage} 
          onPageChange={(page) => fetchSessions(page)} 
          onItemsPerPageChange={(limit) => {
            setItemsPerPage(limit);
            fetchSessions(1, false, limit);
          }}
          label="sesi"
        />
        <div className="table-responsive">
          <table className="modern-table" style={{ minWidth: "900px" }}>
            <thead>
              <tr>
                <th>Kasir</th>
                <th>Status Sesi</th>
                <th>Waktu Buka</th>
                <th>Waktu Tutup</th>
                <th style={{ textAlign: "right" }}>Modal Awal</th>
                <th style={{ textAlign: "right" }}>Penjualan</th>
                <th style={{ textAlign: "right" }}>Uang Diharapkan</th>
                <th style={{ textAlign: "right" }}>Uang Fisik Kasir</th>
                <th style={{ textAlign: "center" }}>Selisih Kas</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="9" style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>
                    <RefreshCw className="animate-spin" size={24} style={{ margin: "0 auto 8px auto", display: "block" }} />
                    Memuat data sesi kasir...
                  </td>
                </tr>
              ) : filteredSessions.length > 0 ? (
                filteredSessions.map((s) => {
                  const isOpen = s.status === "open";
                  return (
                    <tr key={s.id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <div style={{ 
                            width: "32px", 
                            height: "32px", 
                            borderRadius: "50%", 
                            backgroundColor: isOpen ? "rgba(16, 185, 129, 0.15)" : "var(--bg-hover)", 
                            color: isOpen ? "#10b981" : "var(--text-muted)",
                            display: "flex", 
                            alignItems: "center", 
                            justifyContent: "center", 
                            fontWeight: "bold",
                            fontSize: "12px",
                            border: isOpen ? "1px solid rgba(16, 185, 129, 0.3)" : "1px solid var(--border)"
                          }}>
                            {s.user_name ? s.user_name.charAt(0).toUpperCase() : "K"}
                          </div>
                          <div>
                            <div style={{ fontWeight: "600", color: "var(--text-main)" }}>{s.user_name}</div>
                            <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>{s.user?.email || "ID #" + s.user_id}</div>
                          </div>
                        </div>
                      </td>

                      <td>
                        {isOpen ? (
                          <span className="badge badge-success">
                            <span style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: "#10b981" }} />
                            Online (Buka)
                          </span>
                        ) : (
                          <span className="badge badge-neutral">
                            Selesai (Tutup)
                          </span>
                        )}
                      </td>

                      <td style={{ color: "var(--text-muted)", fontSize: "13px" }}>
                        {formatDateTime(s.opened_at)}
                      </td>

                      <td style={{ color: "var(--text-muted)", fontSize: "13px" }}>
                        {isOpen ? (
                          <span style={{ color: "#10b981", fontStyle: "italic", fontSize: "12px" }}>Sedang Berlangsung...</span>
                        ) : (
                          formatDateTime(s.closed_at)
                        )}
                      </td>

                      <td style={{ textAlign: "right", fontWeight: "600" }}>
                        {formatCurrency(s.opening_balance)}
                      </td>

                      <td style={{ textAlign: "right" }}>
                        <div style={{ fontWeight: "600", color: "var(--text-main)" }}>{formatCurrency(s.total_sales)}</div>
                        <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>{s.total_transactions || 0} trx</div>
                        {s.total_returns > 0 && (
                          <div style={{ fontSize: "11px", color: "var(--danger)", marginTop: "2px", fontWeight: "500" }}>
                            Retur: -{formatCurrency(s.total_returns)}
                          </div>
                        )}
                        {s.total_expenses > 0 && (
                          <div style={{ fontSize: "11px", color: "#f59e0b", marginTop: "2px", fontWeight: "500" }}>
                            Biaya: -{formatCurrency(s.total_expenses)}
                          </div>
                        )}
                      </td>

                      <td style={{ textAlign: "right", fontWeight: "700", color: "var(--accent)" }}>
                        {formatCurrency(s.expected_cash)}
                      </td>

                      <td style={{ textAlign: "right", fontWeight: "700" }}>
                        {isOpen ? (
                          <span style={{ color: "var(--text-muted)", fontSize: "12px" }}>Belum Closing</span>
                        ) : (
                          formatCurrency(s.closing_balance)
                        )}
                      </td>

                      <td style={{ textAlign: "center" }}>
                        {isOpen ? (
                          <span style={{ color: "var(--text-muted)", fontSize: "12px" }}>-</span>
                        ) : s.difference === 0 ? (
                          <span className="badge badge-success">
                            Pas (Rp 0)
                          </span>
                        ) : s.difference < 0 ? (
                          <span className="badge badge-danger">
                            Kurang {formatCurrency(Math.abs(s.difference))}
                          </span>
                        ) : (
                          <span className="badge badge-info">
                            + Lebih {formatCurrency(s.difference)}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="9" style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>
                    {searchQuery || startDate || endDate || statusFilter 
                      ? "Tidak ada sesi kasir yang cocok dengan filter / pencarian." 
                      : "Belum ada riwayat sesi kasir."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {!loading && (
          <Pagination 
            position="bottom"
            currentPage={pagination.current_page} 
            totalItems={pagination.total} 
            itemsPerPage={itemsPerPage} 
            onPageChange={(page) => fetchSessions(page)} 
          />
        )}
      </div>
    </div>
  );
};

export default CashierSessions;

