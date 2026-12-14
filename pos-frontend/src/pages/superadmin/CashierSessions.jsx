import React, { useState, useEffect, useRef } from "react";
import {
  Search,
  Calendar,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  Store,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { id } from "date-fns/locale";
import useAutoRefresh from "../../hooks/useAutoRefresh";
import Pagination from "../../components/Pagination";
import DateShortcutButtons from "../../components/DateShortcutButtons";
import { PageHeader, StatusBadge, EmptyState, TableSkeleton } from "../../components/ui/DataTableUI";
import { getLocalDateString, parseLocalDate } from "../../utils/date";

const CashierSessions = () => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const requestIdRef = useRef(0);
  const [statusFilter, setStatusFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeCount, setActiveCount] = useState(0);
  const [itemsPerPage, setItemsPerPage] = useState(15);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 15
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchSessions = async (
    page = 1,
    silent = false,
    perPage = itemsPerPage,
    searchVal = debouncedSearch
  ) => {
    if (startDate && endDate && startDate > endDate) {
      if (!silent) toast.error("Tanggal Mulai tidak boleh melewati Tanggal Akhir");
      return;
    }
    const requestId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    try {
      const params = { page, per_page: perPage };
      if (statusFilter && statusFilter !== "all") params.status = statusFilter;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (searchVal) params.search = searchVal;

      const response = await api.get("/cashier-sessions", { params });
      if (requestId !== requestIdRef.current) return;

      const resData = response.data || {};
      const list = Array.isArray(resData.data) ? resData.data : [];
      setSessions(list);
      setPagination({
        current_page: resData.current_page || 1,
        last_page: resData.last_page || 1,
        total: resData.total || 0,
        per_page: resData.per_page || perPage
      });

      const serverActiveCount =
        resData.active_count ??
        resData.open_count ??
        resData.active_sessions_count ??
        resData.summary?.active_count ??
        resData.summary?.open_count ??
        resData.summary?.online_count;

      if (typeof serverActiveCount === "number") {
        setActiveCount(serverActiveCount);
      } else if (statusFilter === "open" && !startDate && !endDate && !searchVal) {
        setActiveCount(resData.total || 0);
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      console.error("Error fetching cashier sessions:", error);
      if (!silent) toast.error("Gagal memuat data sesi kasir");
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (startDate && endDate && startDate > endDate) {
      toast.error("Tanggal Mulai tidak boleh melewati Tanggal Akhir");
      return;
    }
    fetchSessions(1, false, itemsPerPage, debouncedSearch);
  }, [statusFilter, startDate, endDate, debouncedSearch]);

  useAutoRefresh(
    () => fetchSessions(pagination.current_page || 1, true, itemsPerPage, debouncedSearch),
    15000
  );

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

  const [showDateFilter, setShowDateFilter] = useState(false);

  const statusTabs = [
    { id: "all", label: "Semua Status" },
    { id: "open", label: "Sedang Online" },
    { id: "closed", label: "Selesai (Tutup)" },
  ];

  return (
    <div className="animate-fade-in" style={{ paddingBottom: "3rem", color: "var(--text-main)" }}>
      <PageHeader
        title="Monitoring Sesi Kasir"
        description="Pantau kasir yang sedang online/melayani dan riwayat tutup transaksi (closing shift)."
        actions={
          <StatusBadge variant={activeCount > 0 ? "success" : "neutral"} dot>
            {activeCount} Kasir Sedang Online
          </StatusBadge>
        }
      />

      {/* DataTable Card */}
      <div className="dt-card">
        <div className="dt-toolbar">
          <div className="dt-toolbar-left" style={{ flex: "1 1 320px" }}>
            <div className="dt-search">
              <span className="dt-search-icon"><Search size={14} /></span>
              <input
                type="text"
                placeholder="Cari nama kasir atau email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
              {statusTabs.map((tab) => {
                const isSelected = tab.id === "all" ? (statusFilter === "all" || statusFilter === "") : statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`dt-action-btn ${isSelected ? "primary" : ""}`}
                    style={{ height: "32px", padding: "0 10px", fontSize: "12px" }}
                  >
                    {tab.id === "open" && (
                      <span style={{ width: "6px", height: "6px", borderRadius: "9999px", backgroundColor: "var(--success)" }} />
                    )}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="dt-toolbar-right">
            {(searchQuery || (statusFilter && statusFilter !== "all") || startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                  setStartDate("");
                  setEndDate("");
                  setShowDateFilter(false);
                }}
                className="dt-action-btn"
                style={{ height: "32px" }}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDateFilter(!showDateFilter)}
              className={`dt-action-btn ${startDate || endDate ? "primary" : ""}`}
              style={{ height: "32px" }}
            >
              <Calendar size={13} />
              <span>
                {startDate && endDate
                  ? `${startDate} s/d ${endDate}`
                  : startDate
                  ? `Mulai ${startDate}`
                  : endDate
                  ? `s/d ${endDate}`
                  : "Periode"}
              </span>
              {showDateFilter ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>
        </div>

        {showDateFilter && (
          <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)", backgroundColor: "var(--bg-subtle)" }}>
            <div style={{ display: "flex", gap: "12px", alignItems: "flex-end", flexWrap: "wrap" }}>
              <div style={{ flex: "1", minWidth: "170px", maxWidth: "220px" }}>
                <label style={{ display: "block", marginBottom: "4px", color: "var(--text-muted)", fontSize: "12px", fontWeight: 600 }}>Tanggal Mulai</label>
                <div style={{ position: "relative", display: "flex" }}>
                  <Calendar size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", zIndex: 2 }} />
                  <DatePicker
                    selected={parseLocalDate(startDate)}
                    onChange={(date) => {
                      const nextStart = date ? getLocalDateString(date) : "";
                      if (nextStart && endDate && nextStart > endDate) {
                        toast.error("Tanggal Mulai tidak boleh melewati Tanggal Akhir");
                        return;
                      }
                      setStartDate(nextStart);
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

              <div style={{ flex: "1", minWidth: "170px", maxWidth: "220px" }}>
                <label style={{ display: "block", marginBottom: "4px", color: "var(--text-muted)", fontSize: "12px", fontWeight: 600 }}>Tanggal Akhir</label>
                <div style={{ position: "relative", display: "flex" }}>
                  <Calendar size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", zIndex: 2 }} />
                  <DatePicker
                    selected={parseLocalDate(endDate)}
                    onChange={(date) => {
                      const nextEnd = date ? getLocalDateString(date) : "";
                      if (startDate && nextEnd && startDate > nextEnd) {
                        toast.error("Tanggal Akhir tidak boleh lebih awal dari Tanggal Mulai");
                        return;
                      }
                      setEndDate(nextEnd);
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
            </div>

            <div style={{ marginTop: "10px" }}>
              <DateShortcutButtons
                startDate={startDate}
                endDate={endDate}
                onSelectRange={(start, end) => {
                  setStartDate(start);
                  setEndDate(end);
                }}
              />
            </div>
          </div>
        )}

        <div className="dt-table-wrap">
          <table className="dt-table" style={{ minWidth: "960px" }}>
            <thead>
              <tr>
                <th>Kasir</th>
                <th style={{ width: "135px" }}>Status Sesi</th>
                <th>Waktu Buka</th>
                <th>Waktu Tutup</th>
                <th className="dt-num">Modal Awal</th>
                <th className="dt-num">Penjualan</th>
                <th className="dt-num">Uang Diharapkan</th>
                <th className="dt-num">Uang Fisik Kasir</th>
                <th className="text-right">Selisih Kas</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton rows={6} cols={9} />
              ) : sessions.length > 0 ? (
                sessions.map((s) => {
                  const isOpen = s.status === "open";
                  return (
                    <tr key={s.id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <div style={{
                            width: "30px",
                            height: "30px",
                            borderRadius: "9999px",
                            backgroundColor: isOpen ? "var(--success-soft)" : "var(--bg-subtle)",
                            color: isOpen ? "var(--success)" : "var(--text-muted)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 700,
                            fontSize: "12px",
                            border: isOpen ? "1px solid var(--success-border)" : "1px solid var(--border)",
                            flexShrink: 0,
                          }}>
                            {s.user_name ? s.user_name.charAt(0).toUpperCase() : "K"}
                          </div>
                          <div>
                            <div className="dt-cell-title">{s.user_name}</div>
                            <div className="dt-cell-sub">{s.user?.email || "ID #" + s.user_id}</div>
                          </div>
                        </div>
                      </td>

                      <td>
                        {isOpen ? (
                          <StatusBadge variant="success" dot>Online (Buka)</StatusBadge>
                        ) : (
                          <StatusBadge variant="neutral">Selesai (Tutup)</StatusBadge>
                        )}
                      </td>

                      <td style={{ color: "var(--text-muted)", fontSize: "12.5px", whiteSpace: "nowrap" }}>
                        {formatDateTime(s.opened_at)}
                      </td>

                      <td style={{ color: "var(--text-muted)", fontSize: "12.5px", whiteSpace: "nowrap" }}>
                        {isOpen ? (
                          <span style={{ color: "var(--success)", fontStyle: "italic", fontSize: "12px" }}>Sedang Berlangsung...</span>
                        ) : (
                          formatDateTime(s.closed_at)
                        )}
                      </td>

                      <td className="dt-num">
                        {formatCurrency(s.opening_balance)}
                      </td>

                      <td className="dt-num">
                        <div>{formatCurrency(s.total_sales)}</div>
                        <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 500 }}>{s.total_transactions || 0} trx</div>
                        {Number(s.total_sales || 0) > 0 && (
                          <div style={{ fontSize: "10.5px", color: "var(--text-muted)", marginTop: "2px", fontWeight: 500, whiteSpace: "nowrap" }}>
                            Tunai: {formatCurrency(s.total_cash_sales || 0)} • Non-Tunai: {formatCurrency(s.total_non_cash_sales || 0)}
                          </div>
                        )}
                        {s.total_returns > 0 && (
                          <div style={{ fontSize: "11px", color: "var(--danger)", marginTop: "2px", fontWeight: 500 }}>
                            Retur: -{formatCurrency(s.total_returns)}
                          </div>
                        )}
                        {s.total_expenses > 0 && (
                          <div style={{ fontSize: "11px", color: "var(--warning)", marginTop: "2px", fontWeight: 500 }}>
                            Biaya: -{formatCurrency(s.total_expenses)}
                          </div>
                        )}
                      </td>

                      <td className="dt-num" style={{ color: "var(--accent)" }}>
                        {formatCurrency(s.expected_cash)}
                      </td>

                      <td className="dt-num">
                        {isOpen ? (
                          <span style={{ color: "var(--text-muted)", fontSize: "12px", fontWeight: 500 }}>Belum Closing</span>
                        ) : (
                          formatCurrency(s.closing_balance)
                        )}
                      </td>

                      <td style={{ textAlign: "right" }}>
                        {isOpen ? (
                          <span style={{ color: "var(--text-muted)", fontSize: "12px" }}>-</span>
                        ) : s.difference === 0 ? (
                          <StatusBadge variant="success" icon={CheckCircle2}>
                            Pas (Rp 0)
                          </StatusBadge>
                        ) : s.difference < 0 ? (
                          <StatusBadge variant="danger" icon={AlertTriangle}>
                            Kurang {formatCurrency(Math.abs(s.difference))}
                          </StatusBadge>
                        ) : (
                          <StatusBadge variant="info" icon={ArrowUpRight}>
                            + Lebih {formatCurrency(s.difference)}
                          </StatusBadge>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <EmptyState
                  icon={Store}
                  title="Belum ada sesi kasir"
                  description={
                    searchQuery || startDate || endDate || (statusFilter && statusFilter !== "all")
                      ? "Tidak ada sesi kasir yang cocok dengan filter / pencarian."
                      : "Riwayat sesi kasir akan muncul saat kasir membuka shift."
                  }
                  colSpan={9}
                />
              )}
            </tbody>
          </table>
        </div>

        {!loading && (
          <Pagination
            currentPage={pagination.current_page}
            totalItems={pagination.total}
            itemsPerPage={itemsPerPage}
            resetPageOnLimitChange={false}
            onPageChange={(page) => fetchSessions(page)}
            onItemsPerPageChange={(limit) => {
              setItemsPerPage(limit);
              setPagination(prev => ({ ...prev, current_page: 1 }));
              fetchSessions(1, false, limit);
            }}
            label="sesi"
          />
        )}
      </div>
    </div>
  );
};

export default CashierSessions;

