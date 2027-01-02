Pod::Spec.new do |s|
  s.name           = 'SelectionMenu'
  s.version        = '0.1.0'
  s.summary        = 'The app\'s items in the menu over selected text'
  s.description    = 'Expo native view that adds items to the system menu over text selected inside it.'
  s.author         = 'porksphere'
  s.homepage       = 'https://github.com/porksphere/comical-app'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = 'SelectionMenuModule.swift'
  s.swift_version = '5.9'
end
