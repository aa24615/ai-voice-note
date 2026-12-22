package app.tingji.logic

import app.tingji.data.Note
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeParseException

enum class RecordingPeriod(val label: String) {
    All("全部时间"), Today("今天"), Yesterday("昨天"), Week("近 7 天"),
    Last30("近 30 天"), Month("本月"), Custom("自定义日期");

    fun range(today: LocalDate, start: LocalDate?, end: LocalDate?): RecordingRange = when (this) {
        All -> RecordingRange(null, null)
        Today -> RecordingRange(today, today)
        Yesterday -> RecordingRange(today.minusDays(1), today.minusDays(1))
        Week -> RecordingRange(today.minusDays(6), today)
        Last30 -> RecordingRange(today.minusDays(29), today)
        Month -> RecordingRange(today.withDayOfMonth(1), today.withDayOfMonth(today.lengthOfMonth()))
        Custom -> RecordingRange(start, end)
    }
}

data class RecordingRange(val start: LocalDate?, val end: LocalDate?) {
    val invalid get() = start != null && end != null && start > end

    fun filter(notes: List<Note>, name: String, zone: ZoneId = ZoneId.systemDefault()): List<Note> {
        if (invalid) return emptyList()
        val query = name.trim()
        if (start == null && end == null && query.isEmpty()) return notes
        return notes.filter { note ->
            if (!note.title.contains(query, ignoreCase = true)) return@filter false
            if (start == null && end == null) return@filter true
            val day = try {
                Instant.parse(note.createdAt).atZone(zone).toLocalDate()
            } catch (_: DateTimeParseException) {
                return@filter false
            }
            (start == null || day >= start) && (end == null || day <= end)
        }
    }
}
