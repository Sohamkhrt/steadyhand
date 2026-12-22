#include "window.h"

#include <QApplication>
#include <QCloseEvent>
#include <QHBoxLayout>
#include <QVBoxLayout>

#include <algorithm>

#include "theme.h"

namespace {

/** Auto-click choices, tenths of a second. */
constexpr int kAutoClickTimes[] = {0, 10, 15, 20, 30};
const char* const kAutoClickLabels[] = {"Off", "1 s", "1.5 s", "2 s", "3 s"};
constexpr int kAutoClickChoices = 5;

QLabel* label(const QString& text, bool quiet = false) {
    auto* l = new QLabel(text);
    l->setProperty("quiet", quiet);
    l->setWordWrap(true);
    return l;
}

/** A row of buttons of which one is chosen. The first means off. */
QButtonGroup* choices(QBoxLayout* into, const QStringList& labels, const char* kind, const QString& name) {
    auto* row = new QHBoxLayout;
    row->setSpacing(8);
    auto* group = new QButtonGroup(row);
    for (int i = 0; i < labels.size(); i++) {
        auto* b = new QPushButton(labels[i]);
        b->setCheckable(true);
        b->setProperty("choice", i == 0 ? "off" : kind);
        b->setAccessibleName(name + ": " + labels[i]);
        group->addButton(b, i);
        row->addWidget(b, 1);
    }
    into->addLayout(row);
    return group;
}

}  // namespace

Window::Window()
    : autoChoice_(std::clamp(saved_.value("autoClickChoice", 3).toInt(), 1, kAutoClickChoices - 1)),
      shortcuts_([this](platform::Shortcuts::Action action) {
          if (action == platform::Shortcuts::Toggle) toggle();
          else if (action == platform::Shortcuts::AutoClick) toggleAutoClick();
          else quit();
      }) {
    settings_.steadying = saved_.value("on", false).toBool();
    settings_.steadiness = std::clamp(saved_.value("steadiness", steady::kDefaultSteadiness).toInt(), 0, 100);
    if (saved_.value("autoClick", false).toBool()) settings_.autoClick = kAutoClickTimes[autoChoice_];
    build();
    addTray();
    qApp->installEventFilter(this);
    connect(&timer_, &QTimer::timeout, this, [this] { onTimer(); });
    timer_.setTimerType(Qt::PreciseTimer);
    timer_.start(33);
    apply();
}

void Window::build() {
    setObjectName("window");
    setAttribute(Qt::WA_StyledBackground);
    setWindowTitle("SteadyHand");
    setStyleSheet(theme::kStyle);

    auto* column = new QVBoxLayout(this);
    column->setContentsMargins(0, 14, 0, 14);
    column->setSpacing(0);
    const auto section = [&](int top, int spacing) {
        auto* box = new QVBoxLayout;
        box->setContentsMargins(20, top, 20, 0);
        box->setSpacing(spacing);
        column->addLayout(box);
        return box;
    };

    auto* first = section(0, 0);
    toggle_ = new QPushButton;
    toggle_->setObjectName("toggle");
    toggle_->setCheckable(true);
    // Screen readers and switch controls toggle a button without clicking it, so listen for that.
    connect(toggle_, &QPushButton::toggled, this, [this](bool on) {
        if (on != (allowed_ && settings_.steadying)) toggle();
    });
    first->addWidget(toggle_);
    column->addSpacing(12);

    auto* panel = new QWidget;
    panel->setObjectName("panel");
    panel->setAttribute(Qt::WA_StyledBackground);
    auto* panelBox = new QVBoxLayout(panel);
    panelBox->setContentsMargins(0, 0, 0, 10);
    panelBox->setSpacing(2);
    trace_ = new TraceView(panel);
    panelBox->addWidget(trace_);
    headline_ = label("");
    headline_->setObjectName("headline");
    detail_ = label("");
    for (QLabel* l : {headline_, detail_}) {
        l->setContentsMargins(20, 0, 20, 0);
        panelBox->addWidget(l);
    }
    column->addWidget(panel);

    auto* steadiness = section(10, 0);
    auto* row = new QHBoxLayout;
    auto* name = label("Steadiness");
    steadinessValue_ = label("");
    steadinessValue_->setAlignment(Qt::AlignRight);
    row->addWidget(name);
    row->addWidget(steadinessValue_);
    steadiness->addLayout(row);
    steadiness_ = new QSlider(Qt::Horizontal);
    steadiness_->setRange(0, 100);
    steadiness_->setSingleStep(5);
    steadiness_->setPageStep(10);
    steadiness_->setValue(settings_.steadiness);
    steadiness_->setAccessibleName("Steadiness");
    connect(steadiness_, &QSlider::valueChanged, this, [this](int value) {
        settings_.steadiness = value;
        saved_.setValue("steadiness", value);
        apply();
    });
    steadiness->addWidget(steadiness_);
    steadiness->addWidget(label("Higher is steadier, but slower to follow your hand.", true));

    auto* autoClick = section(12, 5);
    autoClick->addWidget(label("Auto-click"));
    QStringList times;
    for (const char* t : kAutoClickLabels) times << t;
    auto_ = choices(autoClick, times, "auto", "Auto-click");
    auto_->button(settings_.autoClick ? autoChoice_ : 0)->setChecked(true);
    connect(auto_, &QButtonGroup::idToggled, this, [this](int i, bool on) {
        if (on && settings_.autoClick != kAutoClickTimes[i]) setAutoClick(i);
    });
    autoClick->addWidget(label(platform::cursorPositionKnown() ? "Rest the pointer. A ring fills, then it clicks."
                                                               : "Rest the pointer for this long, and it clicks.", true));

    auto* practice = section(12, 5);
    practice->addWidget(label("Practice tremor"));
    QStringList presets;
    for (const auto& p : steady::kTremorPresets) presets << QString::fromWCharArray(p.label);
    practice_ = choices(practice, presets, "practice", "Practice tremor");
    practice_->button(0)->setChecked(true);
    connect(practice_, &QButtonGroup::idToggled, this, [this](int i, bool on) {
        if (on && settings_.practice != i) setPractice(i);
    });
    practice->addWidget(label("Adds a shake, to try it with a steady hand.", true));

    using S = platform::Shortcuts;
    QStringList keys;
    for (const auto& [action, what] : {std::pair{S::Toggle, "on or off"}, {S::AutoClick, "auto-click"}, {S::Quit, "quit, normal pointer"}})
        if (const auto key = shortcuts_.name(action); !key.empty()) keys << QString("%1: %2").arg(QString::fromStdString(key), what);
    auto* last = section(12, 10);
    if (!keys.isEmpty()) last->addWidget(label(keys.join("\n"), true));
    auto* quitButton = new QPushButton("Quit SteadyHand");
    quitButton->setObjectName("quit");
    connect(quitButton, &QPushButton::clicked, this, [this] { quit(); });
    last->addWidget(quitButton);

    // Fonts differ between systems, so let the text decide the height.
    setFixedWidth(400);
    headline_->setText("X");
    detail_->setText("X");
    ensurePolished();
    setFixedHeight(column->heightForWidth(400));
}

void Window::addTray() {
    connect(menu_.addAction("Open SteadyHand"), &QAction::triggered, this, [this] { bringToFront(); });
    menuToggle_ = menu_.addAction("");
    connect(menuToggle_, &QAction::triggered, this, [this] { toggle(); });
    menuAuto_ = menu_.addAction("");
    connect(menuAuto_, &QAction::triggered, this, [this] { toggleAutoClick(); });
    menu_.addSeparator();
    connect(menu_.addAction("Quit"), &QAction::triggered, this, [this] { quit(); });
    tray_.setIcon(windowIcon().isNull() ? qApp->windowIcon() : windowIcon());
    tray_.setContextMenu(&menu_);
#ifndef Q_OS_MACOS  // there, a click opens the menu
    connect(&tray_, &QSystemTrayIcon::activated, this, [this](QSystemTrayIcon::ActivationReason reason) {
        if (reason == QSystemTrayIcon::Trigger) bringToFront();
    });
#endif
    tray_.show();
}

void Window::toggle() {
    if (!allowed_) {
        toggle_->setChecked(false);
        platform::requestAccess(this);
        return;
    }
    settings_.steadying = !settings_.steadying;
    saved_.setValue("on", settings_.steadying);
    apply();
}

void Window::setAutoClick(int choice) {
    settings_.autoClick = kAutoClickTimes[choice];
    if (choice > 0) autoChoice_ = choice;
    saved_.setValue("autoClick", choice > 0);
    saved_.setValue("autoClickChoice", autoChoice_);
    auto_->button(choice)->setChecked(true);
    apply();
}

void Window::toggleAutoClick() { setAutoClick(settings_.autoClick ? 0 : autoChoice_); }

void Window::setPractice(int preset) {
    settings_.practice = preset;
    practice_->button(preset)->setChecked(true);
    apply();
}

void Window::apply() {
    service_.apply(settings_);
    refresh();
}

void Window::quit() {
    service_.apply({});  // give the mouse back first
    quitting_ = true;
    qApp->quit();
}

void Window::onTimer() {
    const double dwell = service_.status().dwell;
    if (platform::cursorPositionKnown()) ring_.show(dwell);
    refresh();
}

void Window::refresh() {
    using State = PointerStatus::State;
    const PointerStatus s = service_.status();
    allowed_ = s.state != State::NeedsAccess;
    toggle_->setChecked(allowed_ && settings_.steadying);
    toggle_->setText(!allowed_ ? "Allow access" : settings_.steadying ? "Turn off" : "Turn on");
    steadinessValue_->setText(QString::number(settings_.steadiness));
    menuToggle_->setText(toggle_->text());
    menuAuto_->setText(settings_.autoClick ? "Turn auto-click off" : "Turn auto-click on");
    tray_.setToolTip(settings_.steadying ? "SteadyHand is on" : "SteadyHand is off");

    QString headline = "SteadyHand is off", detail = "Your pointer is not being changed.";
    if (!allowed_) {
        headline = "Permission needed";
        detail = QString::fromStdString(platform::accessHint());
    } else if (s.state == State::NoMouse) {
        headline = "No mouse found";
        detail = "Plug one in. Trackpads are not steadied on Linux.";
    } else if (s.state == State::Failed) {
        headline = "The system blocked SteadyHand";
        detail = "Quit, then open it again.";
    } else if (settings_.active()) {
        if (!s.reading || (!s.touched && settings_.practice == 0)) {
            headline = "Move your mouse";
            detail = "SteadyHand measures any tremor as you move.";
        } else if (!s.reading->peakHz) {
            headline = "No tremor detected";
            detail = "Your pointer passes through almost directly.";
        } else {
            headline = QString("%1 Hz tremor").arg(*s.reading->peakHz, 0, 'f', 1);
            const QString size = QString::number(s.reading->tremorRms, 'f', 0);
            detail = settings_.steadying && s.reading->suppression
                         ? QString("%1 px in size, %2% removed").arg(size, QString::number(*s.reading->suppression, 'f', 0))
                         : QString("%1 px in size, not being removed").arg(size);
        }
    }
    headline_->setText(headline);
    detail_->setText(detail);
    trace_->show(s.trail);
}

void Window::bringToFront() {
    showNormal();
    raise();
    activateWindow();
}

void Window::closeEvent(QCloseEvent* event) {
    if (quitting_) return;
    event->ignore();
    if (!QSystemTrayIcon::isSystemTrayAvailable()) {
        showMinimized();  // some Linux desktops have no tray, so stay reachable
        return;
    }
    hide();
    if (toldAboutTray_) return;
    toldAboutTray_ = true;
#ifdef Q_OS_MACOS
    tray_.showMessage("SteadyHand is still running", "Its icon is in the menu bar.");
#else
    tray_.showMessage("SteadyHand is still running", "Click its icon in the panel to open it again.");
#endif
}

bool Window::eventFilter(QObject* target, QEvent* event) {
    if (event->type() == QEvent::Quit) quitting_ = true;  // Command+Q, or logging out
#ifdef Q_OS_MACOS
    if (event->type() == QEvent::ApplicationActivate && !isVisible()) bringToFront();  // clicked in the Dock
#endif
    return QWidget::eventFilter(target, event);
}

QString Window::command(const QString& name) {
    if (name == "toggle") toggle();
    else if (name == "auto-click") toggleAutoClick();
    else if (name == "quit") quit();
    else if (name == "show") bringToFront();
    else if (name == "status")
        return QString("%1; auto-click %2; %3; %4")
            .arg(toggle_->text(), kAutoClickLabels[settings_.autoClick ? autoChoice_ : 0], headline_->text(), detail_->text());
    return {};
}
