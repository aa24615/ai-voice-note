package app.tingji

import app.tingji.data.newRecordingNote
import app.tingji.logic.RecordingPeriod
import app.tingji.logic.RecordingRange
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

class RecordingFilterTest {
    @Test
    fun relativePeriodsUseLocalCalendarDays() {
        val today = LocalDate.of(2024, 1, 1)
        fun range(period: RecordingPeriod) = period.range(today, null, null)
        assertEquals(today, range(RecordingPeriod.Today).start)
        assertEquals(today.minusDays(1), range(RecordingPeriod.Yesterday).end)
        assertEquals(LocalDate.of(2023, 12, 26), range(RecordingPeriod.Week).start)
        assertEquals(LocalDate.of(2023, 12, 3), range(RecordingPeriod.Last30).start)
        val feb = RecordingPeriod.Month.range(LocalDate.of(2024, 2, 18), null, null)
        assertEquals(LocalDate.of(2024, 2, 29), feb.end)
    }

    @Test
    fun customBoundsAreInclusiveAndUseCreationTime() {
        val date = LocalDate.of(2026, 12, 22)
        val zone = ZoneId.of("Asia/Shanghai")
        val notes = listOf(
            "2026-12-22T16:00:00Z", "2026-12-22T15:59:59.999Z", "2026-12-21T16:00:00Z",
            "2026-12-21T15:59:59.999Z", "invalid",
        ).mapIndexed { index, time ->
            newRecordingNote(index.toString(), 100, time).copy(
                title = if (index == 2) "培训" else "Ai 周会", remark = "AI", updatedAt = "2026-12-22T10:00:00Z"
            )
        }
        val range = RecordingRange(date, date)
        assertEquals(listOf("1"), range.filter(notes, " ai ", zone).map { it.id })
        assertEquals(listOf("1", "2"), range.filter(notes, " ", zone).map { it.id })
        assertEquals(3, RecordingRange(date, null).filter(notes, "", zone).size)
        assertEquals(3, RecordingRange(null, date).filter(notes, "", zone).size)
        assertTrue(RecordingRange(date.plusDays(1), date).invalid)
        assertEquals(notes, RecordingRange(null, null).filter(notes, "", zone))
    }
}
