/** Schedule wall-clock hours use Moscow time, independently of the device's time zone. */
export const academicLessonInstant = (date: string, time: string) => Date.parse(`${date}T${time}:00+03:00`);
