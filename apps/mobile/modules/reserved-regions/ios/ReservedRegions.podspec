Pod::Spec.new do |s|
  s.name           = 'ReservedRegions'
  s.version        = '0.1.0'
  s.summary        = 'Reports the parts of a view the device covers'
  s.description    = 'Expo native view that reports the occlusion regions UIKit gives for it (reservedRegions, iOS 27.1) and each change to them.'
  s.author         = 'porksphere'
  s.homepage       = 'https://github.com/porksphere/comical-app'
  s.platforms      = { :ios => '15.1', :tvos => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.swift_version = '5.9'
end
