import { useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays, Clock3, Plus, X } from "lucide-react";
import "./CalendarView.css";

type Event = {
  id: number;
  title: string;
  date: string;
  priority: "High" | "Medium" | "Low";
};

const initialEvents: Event[] = [
  { id: 1, title: "Machine Learning Assignment", date: "2026-12-23", priority: "High" },
  { id: 2, title: "Java OOP Project Submission", date: "2026-12-24", priority: "High" },
  { id: 3, title: "Data Structures Lab Record", date: "2026-12-27", priority: "Medium" },
  { id: 4, title: "Python Practice Problems", date: "2026-12-29", priority: "Low" },
];

const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function CalendarView() {
  const [currentDate, setCurrentDate] = useState(new Date(2026, 11, 23));
  const [events, setEvents] = useState(initialEvents);
  const [selectedDate, setSelectedDate] = useState("2026-12-23");
  const [showForm, setShowForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newPriority, setNewPriority] = useState<Event["priority"]>("Medium");

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const dateKey = (day: number) =>
    `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  const selectedEvents = events.filter(event => event.date === selectedDate);

  function changeMonth(direction: number) {
    setCurrentDate(new Date(year, month + direction, 1));
  }

  function addEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setEvents(old => [...old, {
      id: Date.now(),
      title: newTitle.trim(),
      date: selectedDate,
      priority: newPriority
    }]);
    setNewTitle("");
    setShowForm(false);
  }

  function removeEvent(id: number) {
    setEvents(old => old.filter(event => event.id !== id));
  }

  return (
    <div className="cv-page">
      <div className="cv-heading">
        <div>
          <span className="cv-kicker"><CalendarDays size={14} /> DEADLINE MANAGEMENT</span>
          <h1>Your academic <span>calendar.</span></h1>
          <p>Every deadline in one place. Plan ahead and stay in control.</p>
        </div>
        <button className="cv-add-button" onClick={() => setShowForm(true)}>
          <Plus size={17} /> Add deadline
        </button>
      </div>

      <div className="cv-layout">
        <section className="cv-calendar-card">
          <div className="cv-month-header">
            <div>
              <span className="cv-kicker">YOUR SCHEDULE</span>
              <h2>{monthNames[month]} <span>{year}</span></h2>
            </div>
            <div className="cv-month-actions">
              <button onClick={() => changeMonth(-1)} aria-label="Previous month"><ChevronLeft /></button>
              <button onClick={() => changeMonth(1)} aria-label="Next month"><ChevronRight /></button>
            </div>
          </div>

          <div className="cv-week-grid">
            {weekDays.map(day => <div className="cv-weekday" key={day}>{day}</div>)}
            {Array.from({ length: firstDay }, (_, i) => <div className="cv-day cv-blank" key={`blank-${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = i + 1;
              const key = dateKey(day);
              const dayEvents = events.filter(event => event.date === key);
              const isSelected = selectedDate === key;
              const isToday = new Date().toDateString() === new Date(year, month, day).toDateString();

              return (
                <button
                  key={key}
                  className={`cv-day ${isSelected ? "cv-selected" : ""} ${isToday ? "cv-today" : ""}`}
                  onClick={() => setSelectedDate(key)}
                >
                  <span className="cv-day-number">{day}</span>
                  <span className="cv-dots">
                    {dayEvents.slice(0, 3).map(event => (
                      <i key={event.id} className={`cv-dot ${event.priority.toLowerCase()}`} />
                    ))}
                  </span>
                  {dayEvents.length > 0 && <span className="cv-event-count">{dayEvents.length} task{dayEvents.length > 1 ? "s" : ""}</span>}
                </button>
              );
            })}
          </div>

          <div className="cv-legend">
            <span><i className="cv-dot high" /> High priority</span>
            <span><i className="cv-dot medium" /> Medium priority</span>
            <span><i className="cv-dot low" /> Low priority</span>
          </div>
        </section>

        <aside className="cv-agenda">
          <div className="cv-agenda-heading">
            <span className="cv-kicker">DAILY AGENDA</span>
            <h2>{new Date(selectedDate + "T12:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long" })}</h2>
            <p>{new Date(selectedDate + "T12:00:00").toLocaleDateString("en-IN", { weekday: "long", year: "numeric" })}</p>
          </div>

          <div className="cv-agenda-list">
            {selectedEvents.length === 0 ? (
              <div className="cv-no-events">
                <CalendarDays size={30} />
                <strong>No deadlines here</strong>
                <span>Enjoy the free time or add a new task.</span>
              </div>
            ) : selectedEvents.map(event => (
              <div className="cv-event" key={event.id}>
                <div className={`cv-event-line ${event.priority.toLowerCase()}`} />
                <div className="cv-event-content">
                  <strong>{event.title}</strong>
                  <span><Clock3 size={13} /> Deadline</span>
                  <small className={`cv-priority ${event.priority.toLowerCase()}`}>{event.priority} priority</small>
                </div>
                <button className="cv-remove" onClick={() => removeEvent(event.id)} aria-label="Remove deadline"><X size={15} /></button>
              </div>
            ))}
          </div>

          <button className="cv-agenda-add" onClick={() => setShowForm(true)}>
            <Plus size={16} /> Add to this date
          </button>
        </aside>
      </div>

      <div className="cv-calendar-footer">
        <div><span className="cv-online-dot" /> CALENDAR SYSTEM ONLINE</div>
        <span>{events.length} scheduled deadlines</span>
      </div>

      {showForm && (
        <div className="cv-modal-bg" onClick={() => setShowForm(false)}>
          <form className="cv-modal" onSubmit={addEvent} onClick={e => e.stopPropagation()}>
            <div className="cv-modal-top">
              <div><span className="cv-kicker">NEW SCHEDULE ITEM</span><h2>Add a deadline</h2></div>
              <button type="button" onClick={() => setShowForm(false)}><X /></button>
            </div>
            <label>Assignment name
              <input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Enter assignment name" required autoFocus />
            </label>
            <label>Deadline date
              <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} required />
            </label>
            <label>Priority
              <select value={newPriority} onChange={e => setNewPriority(e.target.value as Event["priority"])}>
                <option>High</option><option>Medium</option><option>Low</option>
              </select>
            </label>
            <button type="submit" className="cv-add-button cv-submit"><Plus size={17} /> Save deadline</button>
          </form>
        </div>
      )}
    </div>
  );
}