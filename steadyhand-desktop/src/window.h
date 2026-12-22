#pragma once
#include <QButtonGroup>
#include <QLabel>
#include <QMenu>
#include <QPushButton>
#include <QSettings>
#include <QSlider>
#include <QSystemTrayIcon>
#include <QTimer>
#include <QWidget>

#include "dwell_ring.h"
#include "platform.h"
#include "pointer_service.h"
#include "trace_view.h"

class Window : public QWidget {
public:
    Window();

    /** Runs a command from another copy of the program: toggle, auto-click, quit, status or show. */
    QString command(const QString& name);
    void bringToFront();

protected:
    void closeEvent(QCloseEvent* event) override;
    bool eventFilter(QObject* target, QEvent* event) override;

private:
    void build();
    void addTray();
    void toggle();
    void setAutoClick(int choice);
    void toggleAutoClick();
    void setPractice(int preset);
    void quit();
    void apply();
    void refresh();
    void onTimer();

    QSettings saved_;
    PointerSettings settings_;
    /** The time the shortcut switches back on: an index into the choices, never 0. */
    int autoChoice_;
    bool allowed_ = true, quitting_ = false, toldAboutTray_ = false;

    QPushButton* toggle_;
    TraceView* trace_;
    QLabel *headline_, *detail_, *steadinessValue_;
    QSlider* steadiness_;
    QButtonGroup *auto_, *practice_;
    QMenu menu_;
    QAction *menuToggle_, *menuAuto_;
    QSystemTrayIcon tray_;
    QTimer timer_;
    DwellRing ring_;
    PointerService service_;
    platform::Shortcuts shortcuts_;
};
