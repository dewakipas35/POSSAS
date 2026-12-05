import React from "react";

const DateShortcutButtons = ({ startDate, endDate, onSelectRange, showAll = true }) => {
  const getLocalDateString = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const today = new Date();
  const todayStr = getLocalDateString(today);

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = getLocalDateString(yesterday);

  // Minggu Ini (Senin s/d Minggu)
  const currentDay = today.getDay(); // 0: Sun, 1: Mon, ...
  const diffToMon = currentDay === 0 ? -6 : 1 - currentDay;
  const monday = new Date(today);
  monday.setDate(today.getDate() + diffToMon);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const mondayStr = getLocalDateString(monday);
  const sundayStr = getLocalDateString(sunday);

  // Bulan Ini
  const firstDayMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastDayMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const firstDayStr = getLocalDateString(firstDayMonth);
  const lastDayStr = getLocalDateString(lastDayMonth);

  const shortcuts = [
    ...(showAll ? [{
      id: "all",
      label: "Semua",
      start: "",
      end: "",
      isActive: !startDate && !endDate
    }] : []),
    {
      id: "today",
      label: "Hari Ini",
      start: todayStr,
      end: todayStr,
      isActive: startDate === todayStr && endDate === todayStr
    },
    {
      id: "yesterday",
      label: "Kemarin",
      start: yesterdayStr,
      end: yesterdayStr,
      isActive: startDate === yesterdayStr && endDate === yesterdayStr
    },
    {
      id: "this_week",
      label: "Minggu Ini",
      start: mondayStr,
      end: sundayStr,
      isActive: startDate === mondayStr && endDate === sundayStr
    },
    {
      id: "this_month",
      label: "Bulan Ini",
      start: firstDayStr,
      end: lastDayStr,
      isActive: startDate === firstDayStr && endDate === lastDayStr
    }
  ];

  return (
    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", marginTop: "12px" }}>
      <span style={{ fontSize: "13px", color: "var(--text-muted)", fontWeight: "500", marginRight: "4px" }}>
        Shortcut:
      </span>
      {shortcuts.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onSelectRange(s.start, s.end)}
          className="hover-scale"
          style={{
            padding: "6px 14px",
            borderRadius: "20px",
            fontSize: "13px",
            fontWeight: s.isActive ? "600" : "500",
            backgroundColor: s.isActive ? "var(--accent)" : "var(--bg-hover)",
            color: s.isActive ? "#ffffff" : "var(--text-main)",
            border: s.isActive ? "1px solid var(--accent)" : "1px solid var(--border)",
            cursor: "pointer",
            transition: "all 0.2s ease",
            boxShadow: s.isActive ? "0 2px 8px rgba(79, 70, 229, 0.25)" : "none"
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
};

export default DateShortcutButtons;

