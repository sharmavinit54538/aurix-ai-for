import { useState, useCallback, useMemo, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Grid,
  List,
  Filter,
  Download,
  UserPlus,
  Plus,
  MoreVertical,
  Home,
  Briefcase,
  Users,
  Gift,
  Clock,
  AlertTriangle,
  Calendar as TodayIcon,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTeamCalendar } from "@/hooks/useManagerApi";
import { useTeamMembers } from "@/hooks/useManagerApi";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isSameMonth, addMonths, subMonths, startOfWeek, endOfWeek, addWeeks, subWeeks, startOfDay } from "date-fns";
import { cn } from "@/lib/utils";
import { statusBadgeClass } from "@/lib/status-styles";

const EVENT_TYPE_CONFIG: Record<string, { label: string; icon: React.ReactNode; color: string; bgColor: string }> = {
  leave: { label: "Leave", icon: <Home className="h-3.5 w-3.5" />, color: "text-blue-600", bgColor: "bg-blue-100 dark:bg-blue-900/30" },
  holiday: { label: "Holiday", icon: <Gift className="h-3.5 w-3.5" />, color: "text-green-600", bgColor: "bg-green-100 dark:bg-green-900/30" },
  shift: { label: "Shift", icon: <Clock className="h-3.5 w-3.5" />, color: "text-purple-600", bgColor: "bg-purple-100 dark:bg-purple-900/30" },
  meeting: { label: "Meeting", icon: <Users className="h-3.5 w-3.5" />, color: "text-indigo-600", bgColor: "bg-indigo-100 dark:bg-indigo-900/30" },
  birthday: { label: "Birthday", icon: <Gift className="h-3.5 w-3.5" />, color: "text-pink-600", bgColor: "bg-pink-100 dark:bg-pink-900/30" },
  anniversary: { label: "Anniversary", icon: <AlertTriangle className="h-3.5 w-3.5" />, color: "text-orange-600", bgColor: "bg-orange-100 dark:bg-orange-900/30" },
  deadline: { label: "Deadline", icon: <AlertTriangle className="h-3.5 w-3.5" />, color: "text-red-600", bgColor: "bg-red-100 dark:bg-red-900/30" },
};

const STATUS_CONFIG = {
  approved: { label: "Approved", class: statusBadgeClass("approved") },
  pending: { label: "Pending", class: statusBadgeClass("warning") },
  rejected: { label: "Rejected", class: statusBadgeClass("critical") },
  scheduled: { label: "Scheduled", class: statusBadgeClass("info") },
  completed: { label: "Completed", class: statusBadgeClass("approved") },
};

export function TeamCalendarPage() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<"month" | "week" | "day">("month");
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [eventFilters, setEventFilters] = useState<string[]>(Object.keys(EVENT_TYPE_CONFIG));
  const [selectedEvent, setSelectedEvent] = useState<any>(null);

  const { data: teamMembers } = useTeamMembers({ limit: 500 });
  const employees = teamMembers?.items || [];

  const startDate = useMemo(() => {
    switch (viewMode) {
      case "month":
        return startOfMonth(currentDate);
      case "week":
        return startOfWeek(currentDate, { weekStartsOn: 1 });
      case "day":
        return startOfDay(currentDate);
    }
  }, [currentDate, viewMode]);

  const endDate = useMemo(() => {
    switch (viewMode) {
      case "month":
        return endOfMonth(currentDate);
      case "week":
        return endOfWeek(currentDate, { weekStartsOn: 1 });
      case "day":
        return startOfDay(currentDate);
    }
  }, [currentDate, viewMode]);

  const { data: calendarData, isLoading } = useTeamCalendar(
    startDate.toISOString().split("T")[0],
    endDate.toISOString().split("T")[0]
  );

  const events = useMemo(() => {
    if (!calendarData?.events) return [];
    return calendarData.events.filter((e) => eventFilters.includes(e.type));
  }, [calendarData?.events, eventFilters]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, typeof events> = {};
    events.forEach((event) => {
      const start = new Date(event.startDate);
      const end = new Date(event.endDate);
      const current = new Date(start);
      while (current <= end) {
        const key = format(current, "yyyy-MM-dd");
        if (!map[key]) map[key] = [];
        map[key].push(event);
        current.setDate(current.getDate() + 1);
      }
    });
    return map;
  }, [events]);

  const navigate = (direction: "prev" | "next") => {
    setCurrentDate((prev) => {
      switch (viewMode) {
        case "month":
          return direction === "next" ? addMonths(prev, 1) : subMonths(prev, 1);
        case "week":
          return direction === "next" ? addWeeks(prev, 1) : subWeeks(prev, 1);
        case "day":
          return direction === "next" ? addDays(prev, 1) : subDays(prev, 1);
      }
    });
  };

  const goToToday = () => setCurrentDate(new Date());

  const handleExport = useCallback(async () => {
    try {
      const res = await api.get("/manager/calendar/export", {
        params: { start_date: startDate.toISOString().split("T")[0], end_date: endDate.toISOString().split("T")[0] },
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `calendar-${startDate.toISOString().split("T")[0]}-to-${endDate.toISOString().split("T")[0]}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success("Calendar exported successfully");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export calendar");
    }
  }, [startDate, endDate]);

  if (isLoading && !calendarData) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Team Calendar</h1>
            <p className="text-muted-foreground">Team events, leaves, holidays, and schedules</p>
          </div>
        </div>
        <Card>
          <CardContent className="pt-0 p-6">
            <div className="h-96 bg-muted rounded-xl border border-border animate-pulse" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Team Calendar</h1>
          <p className="text-muted-foreground">Team events, leaves, holidays, and schedules</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleExport} className="gap-2">
            <Download className="h-4 w-4" />
            Export
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => navigate("prev")}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="flex items-center gap-4 px-4">
                <h3 className="font-semibold text-lg min-w-[150px] text-center">
                  {viewMode === "month" && format(currentDate, "MMMM yyyy")}
                  {viewMode === "week" && `${format(startOfWeek(currentDate, { weekStartsOn: 1 }), "MMM d")} - ${format(endOfWeek(currentDate, { weekStartsOn: 1 }), "MMM d, yyyy")}`}
                  {viewMode === "day" && format(currentDate, "EEEE, MMMM d, yyyy")}
                </h3>
              </div>
              <Button variant="outline" size="icon" onClick={() => navigate("next")}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" onClick={goToToday} className="ml-auto">
                <TodayIcon className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Tabs value={viewMode} onValueChange={setViewMode}>
                <TabsList>
                  <TabsTrigger value="month"><Grid className="mr-1 h-4 w-4" /> Month</TabsTrigger>
                  <TabsTrigger value="week"><List className="mr-1 h-4 w-4" /> Week</TabsTrigger>
                  <TabsTrigger value="day"><Calendar className="mr-1 h-4 w-4" /> Day</TabsTrigger>
                </TabsList>
              </Tabs>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="gap-2">
                    <Filter className="h-4 w-4" />
                    Filters
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {Object.entries(EVENT_TYPE_CONFIG).map(([key, config]) => (
                    <label key={key} className="flex items-center gap-2 px-2 py-1.5 hover:bg-accent rounded cursor-pointer">
                      <input
                        type="checkbox"
                        checked={eventFilters.includes(key)}
                        onChange={(e) => setEventFilters((prev) =>
                          e.target.checked ? [...prev, key] : prev.filter((f) => f !== key)
                        )}
                        className="rounded border-border"
                      />
                      <span className={cn("flex items-center gap-1 text-sm", config.color)}>
                        {config.icon}
                        {config.label}
                      </span>
                    </label>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {viewMode === "month" && <MonthView currentDate={currentDate} eventsByDate={eventsByDate} selectedDate={selectedDate} onSelectDate={setSelectedDate} />}
          {viewMode === "week" && <WeekView currentDate={currentDate} eventsByDate={eventsByDate} selectedDate={selectedDate} onSelectDate={setSelectedDate} />}
          {viewMode === "day" && <DayView currentDate={currentDate} eventsByDate={eventsByDate} />}
        </CardContent>
      </Card>

      <Dialog open={!!selectedEvent} onOpenChange={(open) => !open && setSelectedEvent(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{selectedEvent ? EVENT_TYPE_CONFIG[selectedEvent.type]?.label : ""} Details</DialogTitle>
            <DialogDescription>{selectedEvent?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {selectedEvent && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className={cn(EVENT_TYPE_CONFIG[selectedEvent.type]?.bgColor, EVENT_TYPE_CONFIG[selectedEvent.type]?.color)}>
                    {EVENT_TYPE_CONFIG[selectedEvent.type]?.icon}
                    {EVENT_TYPE_CONFIG[selectedEvent.type]?.label}
                  </Badge>
                  {selectedEvent.status && (
                    <Badge variant="outline" className={STATUS_CONFIG[selectedEvent.status as keyof typeof STATUS_CONFIG]?.class}>
                      {STATUS_CONFIG[selectedEvent.status as keyof typeof STATUS_CONFIG]?.label}
                    </Badge>
                  )}
                </div>
                <div className="space-y-2">
                  <div><span className="text-muted-foreground">Employee: </span>{selectedEvent.employeeName || "Team"}</div>
                  <div><span className="text-muted-foreground">Department: </span>{selectedEvent.department || "All"}</div>
                  <div><span className="text-muted-foreground">From: </span>{formatDateStr(selectedEvent.startDate)}</div>
                  <div><span className="text-muted-foreground">To: </span>{formatDateStr(selectedEvent.endDate)}</div>
                  {selectedEvent.type === "leave" && <div><span className="text-muted-foreground">Leave Type: </span>{selectedEvent.leaveType || "—"}</div>}
                  {selectedEvent.type === "shift" && <div><span className="text-muted-foreground">Shift: </span>{selectedEvent.shiftName || "—"}</div>}
                  {selectedEvent.type === "meeting" && <div><span className="text-muted-foreground">Organizer: </span>{selectedEvent.organizer || "—"}</div>}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MonthView({ currentDate, eventsByDate, selectedDate, onSelectDate }: {
  currentDate: Date;
  eventsByDate: Record<string, any[]>;
  selectedDate: Date | null;
  onSelectDate: (date: Date | null) => void;
}) {
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);
  const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: calendarStart, end: calendarEnd });

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <div className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-border">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
          <div key={day} className="p-2 text-center text-xs font-medium text-muted-foreground">{day}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const dayKey = format(day, "yyyy-MM-dd");
          const dayEvents = eventsByDate[dayKey] || [];
          const isCurrentMonth = isSameMonth(day, currentDate);
          const isToday = isSameDay(day, today);
          const isSelected = selectedDate && isSameDay(day, selectedDate);

          return (
            <button
              key={dayKey}
              onClick={() => onSelectDate(day)}
              className={cn(
                "relative min-h-[100px] p-2 border-r border-b border-border",
                "hover:bg-accent/50 transition-colors",
                "flex flex-col",
                !isCurrentMonth && "text-muted-foreground/50 bg-muted/30",
                isToday && "bg-primary/10",
                isSelected && "ring-2 ring-primary ring-offset-2"
              )}
              style={{ minHeight: "100px" }}
            >
              <div className={cn("flex items-center justify-between mb-1", isToday && "text-primary font-semibold")}>
                <span>{format(day, "d")}</span>
                {dayEvents.length > 0 && (
                  <Badge variant="outline" className="text-xs h-5 px-1.5">
                    {dayEvents.length}
                  </Badge>
                )}
              </div>
              <div className="flex-1 overflow-y-auto space-y-1">
                {dayEvents.slice(0, 3).map((event) => (
                  <div
                    key={event.id}
                    className={cn(
                      "text-[10px] px-1.5 py-0.5 rounded truncate cursor-pointer hover:bg-accent",
                      EVENT_TYPE_CONFIG[event.type]?.bgColor,
                      EVENT_TYPE_CONFIG[event.type]?.color
                    )}
                    onClick={(e) => { e.stopPropagation(); }}
                  >
                    {EVENT_TYPE_CONFIG[event.type]?.icon}
                    {event.employeeName || "Team"}: {event.type}
                  </div>
                ))}
                {dayEvents.length > 3 && (
                  <div className="text-[10px] text-center text-muted-foreground">
                    +{dayEvents.length - 3} more
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WeekView({ currentDate, eventsByDate, selectedDate, onSelectDate }: {
  currentDate: Date;
  eventsByDate: Record<string, any[]>;
  selectedDate: Date | null;
  onSelectDate: (date: Date | null) => void;
}) {
  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(currentDate, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: weekStart, end: weekEnd });
  const hours = Array.from({ length: 24 }, (_, i) => i);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-border">
            <th className="w-20 p-2 text-right text-xs text-muted-foreground border-r border-border">Time</th>
            {days.map((day) => (
              <th key={format(day, "yyyy-MM-dd")} className={cn(
                "p-2 text-center text-sm font-medium border-r border-border",
                isSameDay(day, today) && "bg-primary/10 text-primary"
              )}>
                <div>{format(day, "EEE")}</div>
                <div className="text-lg font-semibold">{format(day, "d")}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hours.map((hour) => (
            <tr key={hour} className="border-b border-border/50">
              <td className="w-20 p-1 text-right text-xs text-muted-foreground border-r border-border">
                {format(new Date(2000, 0, 1, hour), "h a")}
              </td>
              {days.map((day) => {
                const dayKey = format(day, "yyyy-MM-dd");
                const dayEvents = eventsByDate[dayKey] || [];
                const hourEvents = dayEvents.filter((e) => {
                  const start = new Date(e.startDate);
                  const end = new Date(e.endDate);
                  return start.getHours() <= hour && end.getHours() >= hour;
                });
                return (
                  <td key={dayKey} className="relative min-h-[60px] p-1 border-r border-border" style={{ minHeight: "60px" }}>
                    {hourEvents.map((event) => (
                      <div
                        key={event.id}
                        className={cn(
                          "absolute left-1 right-1 text-[10px] px-1.5 py-0.5 rounded cursor-pointer",
                          EVENT_TYPE_CONFIG[event.type]?.bgColor,
                          EVENT_TYPE_CONFIG[event.type]?.color
                        )}
                        style={{ top: `${(new Date(event.startDate).getMinutes() / 60) * 100}%`, height: `${Math.max(20, (new Date(event.endDate).getHours() - new Date(event.startDate).getHours()) * 100 + (new Date(event.endDate).getMinutes() - new Date(event.startDate).getMinutes()) / 60 * 100)}%` }}
                      >
                        {EVENT_TYPE_CONFIG[event.type]?.icon}
                        {event.employeeName || "Team"}
                      </div>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DayView({ currentDate, eventsByDate }: { currentDate: Date; eventsByDate: Record<string, any[]> }) {
  const dayKey = format(currentDate, "yyyy-MM-dd");
  const dayEvents = eventsByDate[dayKey] || [];
  const hours = Array.from({ length: 24 }, (_, i) => i);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
        <h3 className="font-semibold text-lg">{format(currentDate, "EEEE, MMMM d, yyyy")}</h3>
        <Badge variant="outline">{dayEvents.length} events</Badge>
      </div>

      {dayEvents.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          <Calendar className="mx-auto mb-3 h-12 w-12 text-muted-foreground" />
          <p>No events scheduled for this day</p>
        </div>
      ) : (
        <div className="space-y-3">
          {dayEvents.sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()).map((event) => (
            <Card key={event.id} className="p-4">
              <div className="flex items-start gap-4">
                <div className={cn("p-2 rounded-lg", EVENT_TYPE_CONFIG[event.type]?.bgColor)}>
                  {EVENT_TYPE_CONFIG[event.type]?.icon}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-medium">{event.title || event.type}</h4>
                    <Badge variant="outline" className={cn(EVENT_TYPE_CONFIG[event.type]?.bgColor, EVENT_TYPE_CONFIG[event.type]?.color)}>
                      {EVENT_TYPE_CONFIG[event.type]?.label}
                    </Badge>
                    {event.status && (
                      <Badge variant="outline" className={STATUS_CONFIG[event.status as keyof typeof STATUS_CONFIG]?.class}>
                        {STATUS_CONFIG[event.status as keyof typeof STATUS_CONFIG]?.label}
                      </Badge>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-4 text-sm text-muted-foreground">
                    <span>{event.employeeName || "Team"}</span>
                    <span>{event.department || "All"}</span>
                    <span>{format(new Date(event.startDate), "h:mm a")} - {format(new Date(event.endDate), "h:mm a")}</span>
                    {event.type === "leave" && <span>Leave: {event.leaveType}</span>}
                    {event.type === "shift" && <span>Shift: {event.shiftName}</span>}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function subDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() - days);
  return result;
}

function formatDateStr(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    const day = parseInt(match[3], 10);
    const localDate = new Date(year, month, day);
    return localDate.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}