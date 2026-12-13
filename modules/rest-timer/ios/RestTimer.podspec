Pod::Spec.new do |s|
  s.name           = 'RestTimer'
  s.version        = '1.0.0'
  s.summary        = 'The workout Live Activity on the iPhone Lock Screen and Dynamic Island.'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'GROWTH'
  s.homepage       = 'https://growthstrength.app'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.weak_frameworks = 'ActivityKit'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
