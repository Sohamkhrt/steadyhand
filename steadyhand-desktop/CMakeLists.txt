cmake_minimum_required(VERSION 3.22)
project(SteadyHand VERSION 1.2.0 LANGUAGES CXX)
if(APPLE)
  set(CMAKE_OSX_DEPLOYMENT_TARGET 12.0 CACHE STRING "")
  enable_language(OBJCXX)
endif()

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTORCC ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()
find_package(Qt6 REQUIRED COMPONENTS Widgets Network)

# The filter and cursor logic are the Windows app's own files: one copy for every desktop app.
set(shared ${CMAKE_CURRENT_SOURCE_DIR}/../steadyhand-windows/src)
file(GLOB core CONFIGURE_DEPENDS ${shared}/dsp/*.cpp ${shared}/core/*.cpp)

add_executable(steadyhand
  ${core}
  src/session.cpp src/trace_view.cpp src/dwell_ring.cpp src/window.cpp src/main.cpp
  packaging/resources.qrc)
target_include_directories(steadyhand PRIVATE ${shared} src)
target_compile_options(steadyhand PRIVATE -Wall -Wextra)
target_compile_definitions(steadyhand PRIVATE STEADYHAND_VERSION="${PROJECT_VERSION}")
target_link_libraries(steadyhand PRIVATE Qt6::Widgets Qt6::Network)

if(APPLE)
  target_sources(steadyhand PRIVATE src/mac/pointer_service.mm src/mac/platform.mm)
  target_compile_options(steadyhand PRIVATE $<$<COMPILE_LANGUAGE:OBJCXX>:-fobjc-arc>)
  target_link_libraries(steadyhand PRIVATE "-framework ApplicationServices" "-framework AppKit" "-framework Carbon")
  set_target_properties(steadyhand PROPERTIES
    OUTPUT_NAME SteadyHand
    MACOSX_BUNDLE ON
    MACOSX_BUNDLE_INFO_PLIST ${CMAKE_CURRENT_SOURCE_DIR}/packaging/Info.plist.in)
else()
  find_package(X11 REQUIRED)
  find_package(Threads REQUIRED)
  target_sources(steadyhand PRIVATE src/linux/pointer_service.cpp src/linux/platform.cpp)
  target_link_libraries(steadyhand PRIVATE X11::X11 Threads::Threads)

  include(GNUInstallDirs)
  install(TARGETS steadyhand)
  install(FILES packaging/steadyhand.desktop DESTINATION ${CMAKE_INSTALL_DATADIR}/applications)
  install(FILES packaging/steadyhand.png DESTINATION ${CMAKE_INSTALL_DATADIR}/icons/hicolor/256x256/apps)
  install(FILES packaging/70-steadyhand.rules DESTINATION /usr/lib/udev/rules.d COMPONENT system)

  set(CPACK_GENERATOR DEB)
  set(CPACK_PACKAGE_NAME steadyhand)
  set(CPACK_PACKAGE_CONTACT "SteadyHand <179716474+Sohamkhrt@users.noreply.github.com>")
  set(CPACK_PACKAGE_DESCRIPTION_SUMMARY "Takes hand tremor out of the mouse pointer")
  set(CPACK_PACKAGE_HOMEPAGE_URL "https://github.com/Sohamkhrt/steadyhand")
  set(CPACK_PACKAGING_INSTALL_PREFIX /usr)
  set(CPACK_STRIP_FILES ON)
  set(CPACK_DEBIAN_FILE_NAME DEB-DEFAULT)
  set(CPACK_DEBIAN_PACKAGE_SHLIBDEPS ON)
  set(CPACK_DEBIAN_PACKAGE_DEPENDS "udev, qt6-qpa-plugins | libqt6gui6")
  set(CPACK_DEBIAN_PACKAGE_SECTION utils)
  set(CPACK_DEBIAN_PACKAGE_CONTROL_EXTRA ${CMAKE_CURRENT_SOURCE_DIR}/packaging/postinst)
  include(CPack)
endif()

add_executable(session_test EXCLUDE_FROM_ALL ${core} src/session.cpp tests/session_test.cpp)
target_include_directories(session_test PRIVATE ${shared} src)

add_executable(pointer_test EXCLUDE_FROM_ALL ${core} tests/pointer_test.cpp)
target_include_directories(pointer_test PRIVATE ${shared})
target_link_libraries(pointer_test PRIVATE Qt6::Widgets)
if(APPLE)
  target_sources(pointer_test PRIVATE tests/hand_mac.cpp)
  target_link_libraries(pointer_test PRIVATE "-framework IOKit")
else()
  target_sources(pointer_test PRIVATE tests/hand_linux.cpp)
endif()
