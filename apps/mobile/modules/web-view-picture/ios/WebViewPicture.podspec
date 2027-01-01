Pod::Spec.new do |s|
  s.name           = 'WebViewPicture'
  s.version        = '0.1.0'
  s.summary        = 'A picture of a web view, taken by the web view'
  s.description    = 'Expo native module that takes a picture of the web view inside a view with its own snapshot call.'
  s.author         = 'porksphere'
  s.homepage       = 'https://github.com/porksphere/comical-app'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = 'WebViewPictureModule.swift'
  s.swift_version = '5.9'
end
