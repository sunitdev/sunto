import AppIntents
import SwiftUI
import WidgetKit

// Today's Goal on the Home Screen, small, medium or large, and on the Lock
// Screen. In the medium and large ones its to-dos tick off in place, and a
// button adds a new to-do; tapping anywhere else opens the goal in the app.
// A second widget only adds a new to-do, on the Home Screen or Lock Screen.

// A day as the app keys it, 'YYYY-MM-DD' in local time.
func dayKey(_ date: Date) -> String {
  let day = Calendar.current.dateComponents([.year, .month, .day], from: date)
  return String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
}
let accent = Color(
  UIColor { traits in
    traits.userInterfaceStyle == .dark
      ? UIColor(red: 0x4b / 255, green: 0xa1 / 255, blue: 1, alpha: 1)
      : UIColor(red: 0x0a / 255, green: 0x6c / 255, blue: 0xf0 / 255, alpha: 1)
  })
let good = Color(
  UIColor { traits in
    traits.userInterfaceStyle == .dark
      ? UIColor(red: 0x32 / 255, green: 0xd7 / 255, blue: 0x4b / 255, alpha: 1)
      : UIColor(red: 0x24 / 255, green: 0x8a / 255, blue: 0x3d / 255, alpha: 1)
  })

struct ToggleGoalTodo: AppIntent {
  static var title: LocalizedStringResource = "Complete To-Do"
  static var isDiscoverable = false
  @Parameter(title: "To-Do") var id: String
  @Parameter(title: "Completed") var completed: Bool
  init() {}
  init(id: String, completed: Bool) {
    self.id = id
    self.completed = completed
  }
  func perform() async throws -> some IntentResult {
    try SharedGoal.tick(id, completed: completed)
    return .result()
  }
}

struct GoalEntry: TimelineEntry {
  let date: Date
  let goal: Goal?
}
extension Goal {
  // What the widget gallery shows before a day is planned.
  static var sample: Goal {
    let today = dayKey(Date())
    let todos = [
      ("Review the design draft", "Work", true),
      ("Book the dentist", "Inbox", true),
      ("Write the weekly update", "Work", false),
      ("Plan the weekend trip", "Home", false),
      ("Water the plants", "Home", false),
    ]
    return Goal(
      goal: todos.enumerated().map { k, todo in
        GoalItem(
          id: String(k), title: todo.0, list: todo.1, planned: today, completed: todo.2,
          completedAt: Double(k))
      }, due: [])
  }
}
struct GoalProvider: TimelineProvider {
  func placeholder(in context: Context) -> GoalEntry { GoalEntry(date: Date(), goal: .sample) }
  func getSnapshot(in context: Context, completion: @escaping (GoalEntry) -> Void) {
    let goal = try? SharedGoal.load()
    let planned = goal?.goal.contains { $0.planned == dayKey(Date()) } ?? false
    completion(GoalEntry(date: Date(), goal: context.isPreview && !planned ? .sample : goal))
  }
  // Today's goal now, and the next day's from midnight. The app reloads the
  // widget whenever the goal changes.
  func getTimeline(in context: Context, completion: @escaping (Timeline<GoalEntry>) -> Void) {
    let goal = try? SharedGoal.load()
    let now = Date()
    let calendar = Calendar.current
    let midnight =
      calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now))
      ?? now.addingTimeInterval(86400)
    completion(
      Timeline(
        entries: [GoalEntry(date: now, goal: goal), GoalEntry(date: midnight, goal: goal)],
        policy: .atEnd))
  }
}

struct Check: View {
  let on: Bool
  var body: some View {
    ZStack {
      if on {
        Circle().fill(accent).widgetAccentable()
        Image(systemName: "checkmark")
          .font(.system(size: 9, weight: .heavy))
          .foregroundStyle(.white)
      } else {
        Circle().strokeBorder(.secondary, lineWidth: 1.5)
      }
    }
    .frame(width: 18, height: 18)
    .frame(width: 28, height: 27)
    .contentShape(Rectangle())
  }
}
struct Row: View {
  let item: GoalItem
  var body: some View {
    HStack(spacing: 8) {
      Button(intent: ToggleGoalTodo(id: item.id, completed: !item.completed)) {
        Check(on: item.completed)
      }
      .buttonStyle(.plain)
      Text(item.title.isEmpty ? "New To-Do" : item.title)
        .font(.footnote)
        .strikethrough(item.completed)
        .foregroundStyle(item.completed ? .secondary : .primary)
        .lineLimit(1)
        .layoutPriority(1)
      Spacer(minLength: 4)
      // A long title leaves the list's name a little room.
      Text(item.list)
        .font(.caption2)
        .foregroundStyle(.secondary)
        .lineLimit(1)
        .frame(minWidth: min(CGFloat(item.list.count) * 6, 64), alignment: .trailing)
    }
  }
}
// Opens the app on a new to-do in the Inbox.
let newTodoURL = URL(string: "sunto://new")!
struct Header: View {
  let progress: String
  var adds = false
  var body: some View {
    HStack(spacing: 6) {
      Image(systemName: "target")
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(accent)
        .widgetAccentable()
      Text("Today’s Goal").font(.subheadline.weight(.semibold))
      Spacer()
      Text(progress)
        .font(.footnote)
        .foregroundStyle(.secondary)
      if adds {
        Link(destination: newTodoURL) {
          Image(systemName: "plus.circle.fill")
            .font(.title3)
            .foregroundStyle(accent)
            .widgetAccentable()
        }
        .accessibilityLabel("New To-Do")
      }
    }
  }
}
// The day's goal as the widget shows it: its to-dos in the goal's order, open
// ones first and then the completed ones as they were completed, as in the
// app, and how many are done.
struct Today {
  let todos: [GoalItem]
  let done: Int
  // How many to-dos are due today or overdue, for planning the day.
  let due: Int
  init(_ goal: Goal, on date: Date) {
    let today = dayKey(date)
    let picked = goal.goal.filter { $0.planned == today }
    todos =
      picked.filter { !$0.completed }
      + picked.filter { $0.completed }.sorted { $0.completedAt < $1.completedAt }
    done = picked.filter { $0.completed }.count
    due = goal.due.filter { $0 <= today }.count
  }
  var complete: Bool { !todos.isEmpty && done == todos.count }
  var progress: String { complete ? "All \(done) done" : "\(done) of \(todos.count) done" }
  // The first to-do still open, if any.
  var next: GoalItem? { todos.first { !$0.completed } }
}
// A ring that fills as the goal's to-dos are completed.
struct Ring: View {
  let done: Int
  let count: Int
  var body: some View {
    ZStack {
      Circle().stroke(Color.secondary.opacity(0.25), lineWidth: 7)
      Circle()
        .trim(from: 0, to: count == 0 ? 0 : CGFloat(done) / CGFloat(count))
        .stroke(accent, style: StrokeStyle(lineWidth: 7, lineCap: .round))
        .rotationEffect(.degrees(-90))
        .widgetAccentable()
      VStack(spacing: 0) {
        Text("\(done)").font(.title2.weight(.bold)).monospacedDigit()
        Text("of \(count)").font(.caption2).foregroundStyle(.secondary)
      }
    }
  }
}
// The goal's progress as one slot per to-do, filled as they are completed.
struct Slots: View {
  let done: Int
  let count: Int
  var body: some View {
    HStack(spacing: 4) {
      ForEach(0..<count, id: \.self) { k in
        Capsule()
          .fill(k < done ? accent : Color.secondary.opacity(0.25))
          .frame(height: 5)
      }
    }
    .widgetAccentable()
  }
}
struct GoalView: View {
  let entry: GoalEntry
  @Environment(\.widgetFamily) var family
  // More rows than any large widget fits, to bound the layouts tried.
  let rows = 16
  var body: some View {
    Group {
      switch family {
      case .accessoryCircular: circular
      case .accessoryRectangular: rectangular
      case .accessoryInline: inline
      case .systemSmall: small
      default: content
      }
    }
    .frame(
      maxWidth: .infinity, maxHeight: .infinity,
      alignment: family == .accessoryCircular ? .center : .topLeading
    )
    .containerBackground(.background, for: .widget)
    .widgetURL(URL(string: "sunto://goal"))
  }
  var today: Today? { entry.goal.map { Today($0, on: entry.date) } }
  // The Lock Screen's round widget: a gauge of the goal's progress.
  @ViewBuilder var circular: some View {
    if let day = today, !day.todos.isEmpty {
      Gauge(value: Double(day.done), in: 0...Double(day.todos.count)) {
        Image(systemName: "target")
      } currentValueLabel: {
        Text("\(day.done)/\(day.todos.count)")
      }
      .gaugeStyle(.accessoryCircularCapacity)
    } else {
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: "target").font(.title2)
      }
    }
  }
  // The Lock Screen's wide widget: the progress and the next to-do.
  var rectangular: some View {
    VStack(alignment: .leading, spacing: 1) {
      Label("Today’s Goal", systemImage: "target")
        .font(.headline)
        .widgetAccentable()
      if let day = today, !day.todos.isEmpty {
        Text(day.progress).font(.caption)
        if let next = day.next {
          Text(next.title.isEmpty ? "New To-Do" : next.title)
            .font(.caption)
            .lineLimit(1)
        }
      } else {
        Text(planText).font(.caption).lineLimit(2)
      }
    }
  }
  // The line above the Lock Screen's clock.
  var inline: some View {
    let day = today
    return Label(
      day.map { $0.todos.isEmpty ? "Plan your day" : $0.progress } ?? "Open Sunto",
      systemImage: "target")
  }
  var planText: String {
    guard let due = today?.due else { return "Open Sunto" }
    return due == 0 ? "Plan your day" : "\(due) due to plan"
  }
  // The small Home Screen widget: a ring of the goal's progress, and the
  // next to-do.
  @ViewBuilder var small: some View {
    if let day = today, !day.todos.isEmpty {
      VStack(alignment: .leading, spacing: 8) {
        HStack(spacing: 5) {
          Image(systemName: "target")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(accent)
            .widgetAccentable()
          Text("Today’s Goal").font(.footnote.weight(.semibold))
        }
        Ring(done: day.done, count: day.todos.count)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .padding(4)
        Text(
          day.complete
            ? "Goal complete" : day.next.map { $0.title.isEmpty ? "New To-Do" : $0.title } ?? ""
        )
        .font(.caption)
        .foregroundStyle(day.complete ? good : .secondary)
        .lineLimit(1)
      }
    } else if entry.goal != nil {
      VStack(alignment: .leading, spacing: 6) {
        Image(systemName: "target")
          .font(.title2)
          .foregroundStyle(accent)
          .widgetAccentable()
        Spacer()
        Text("Plan your day").font(.subheadline.weight(.semibold))
        Text(planText == "Plan your day" ? "Tap to open Sunto." : planText)
          .font(.caption)
          .foregroundStyle(.secondary)
      }
    } else {
      VStack(alignment: .leading, spacing: 6) {
        Image(systemName: "target").font(.title2).foregroundStyle(accent)
        Spacer()
        Text("Open Sunto").font(.subheadline.weight(.semibold))
        Text("Open the app once to show your goal.")
          .font(.caption)
          .foregroundStyle(.secondary)
      }
    }
  }
  @ViewBuilder var content: some View {
    if let goal = entry.goal {
      let day = Today(goal, on: entry.date)
      let todos = day.todos
      let done = day.done
      if todos.isEmpty {
        plan(due: day.due)
      } else {
        VStack(alignment: .leading, spacing: family == .systemMedium ? 6 : 10) {
          Header(progress: day.progress, adds: true)
          Slots(done: done, count: todos.count)
          if done == todos.count && family != .systemMedium {
            Text("Goal complete. Anything else today is a bonus.")
              .font(.caption2)
              .foregroundStyle(good)
          }
          // As many rows as fit the widget, trying every to-do first.
          ViewThatFits(in: .vertical) {
            ForEach(Array(stride(from: min(todos.count, rows), through: 1, by: -1)), id: \.self) {
              list(todos, shown: $0)
            }
          }
        }
      }
    } else {
      message("Open Sunto", "Open the app once to show your goal here.")
    }
  }
  // The first `shown` to-dos; when there are more, a last line says so.
  func list(_ todos: [GoalItem], shown: Int) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      ForEach(todos.prefix(shown), id: \.id) { Row(item: $0) }
      if todos.count > shown {
        Text("\(todos.count - shown) more")
          .font(.caption2)
          .foregroundStyle(.secondary)
          .padding(.leading, 36)
          .padding(.top, 4)
      }
    }
  }
  func plan(due: Int) -> some View {
    message(
      "Plan your day",
      due == 0
        ? "Nothing is due today or overdue. Tap to open Sunto."
        : "\(due == 1 ? "1 to-do is" : "\(due) to-dos are") due today or overdue. Tap to pick the ones you’ll finish."
    )
  }
  func message(_ title: String, _ text: String) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      Header(progress: "", adds: entry.goal != nil)
      Spacer()
      VStack(spacing: 6) {
        Image(systemName: "target")
          .font(.system(size: 30))
          .foregroundStyle(accent)
          .widgetAccentable()
        Text(title).font(.subheadline.weight(.semibold))
        Text(text)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
      }
      .frame(maxWidth: .infinity)
      Spacer()
    }
  }
}

struct SuntoWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "goal", provider: GoalProvider()) { GoalView(entry: $0) }
      .configurationDisplayName("Today’s Goal")
      .description("The to-dos you picked to finish today. Tick them off right here.")
      .supportedFamilies([
        .systemSmall, .systemMedium, .systemLarge,
        .accessoryCircular, .accessoryRectangular, .accessoryInline,
      ])
  }
}

// The New To-Do widget shows the same thing all the time.
struct NewTodoEntry: TimelineEntry { let date: Date }
struct NewTodoProvider: TimelineProvider {
  func placeholder(in context: Context) -> NewTodoEntry { NewTodoEntry(date: Date()) }
  func getSnapshot(in context: Context, completion: @escaping (NewTodoEntry) -> Void) {
    completion(NewTodoEntry(date: Date()))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<NewTodoEntry>) -> Void) {
    completion(Timeline(entries: [NewTodoEntry(date: Date())], policy: .never))
  }
}
struct NewTodoView: View {
  @Environment(\.widgetFamily) var family
  var body: some View {
    Group {
      if family == .accessoryCircular {
        ZStack {
          AccessoryWidgetBackground()
          Image(systemName: "plus").font(.title2.weight(.semibold))
        }
        .accessibilityLabel("New To-Do")
      } else {
        VStack(alignment: .leading) {
          ZStack {
            Circle().fill(accent).widgetAccentable()
            Image(systemName: "plus")
              .font(.title2.weight(.bold))
              .foregroundStyle(.white)
          }
          .frame(width: 44, height: 44)
          Spacer()
          Text("New To-Do").font(.headline)
          Text("Add to the Inbox").font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      }
    }
    .containerBackground(.background, for: .widget)
    .widgetURL(newTodoURL)
  }
}
struct NewTodoWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "new", provider: NewTodoProvider()) { _ in NewTodoView() }
      .configurationDisplayName("New To-Do")
      .description("Opens Sunto on a new to-do in the Inbox.")
      .supportedFamilies([.systemSmall, .accessoryCircular])
  }
}

@main
struct SuntoWidgets: WidgetBundle {
  var body: some Widget {
    SuntoWidget()
    NewTodoWidget()
  }
}
