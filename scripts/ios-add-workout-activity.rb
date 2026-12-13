# Wires the workout Live Activity into the generated iOS project (ios/ is not in git).
# Run it after `expo prebuild` regenerates ios/, then `pod install` from ios/:
#
#   ruby scripts/ios-add-workout-activity.rb
#   (cd ios && LANG=en_US.UTF-8 pod install)
#
# It is safe to run again. It:
#   - lets the app start Live Activities (NSSupportsLiveActivities in ios/GROWTH/Info.plist),
#   - compiles the Lock Screen buttons (targets/workout-activity/WorkoutActivityIntents.swift) into the app,
#   - adds the WorkoutActivity widget extension (targets/workout-activity) and embeds it in the app,
#   - names both bundles from one setting, GROWTH_APP_ID (default app.growthstrength), so a build for
#     another bundle id passes GROWTH_APP_ID=<id> instead of PRODUCT_BUNDLE_IDENTIFIER=<id>.
# Uses the xcodeproj gem that ships with CocoaPods.

require 'xcodeproj'

ROOT = File.expand_path('..', __dir__)
IOS = File.join(ROOT, 'ios')
PROJECT_PATH = File.join(IOS, 'GROWTH.xcodeproj')
APP_TARGET = 'GROWTH'
EXT_TARGET = 'WorkoutActivity'
DEFAULT_APP_ID = 'app.growthstrength'

abort "No iOS project at #{PROJECT_PATH}. Run expo prebuild first." unless File.exist?(PROJECT_PATH)

# 1. The app may start Live Activities.
info_plist = File.join(IOS, 'GROWTH', 'Info.plist')
plist = Xcodeproj::Plist.read_from_path(info_plist)
unless plist['NSSupportsLiveActivities'] == true
  plist['NSSupportsLiveActivities'] = true
  Xcodeproj::Plist.write_to_path(plist, info_plist)
  puts 'Info.plist: NSSupportsLiveActivities = YES'
end

project = Xcodeproj::Project.open(PROJECT_PATH)
app = project.targets.find { |target| target.name == APP_TARGET } or abort "No #{APP_TARGET} target"

# Files live outside ios/, so references are relative to the project's folder (ios/).
group = project.main_group.find_subpath('WorkoutActivity', true)
group.set_source_tree('SOURCE_ROOT')
group.set_path('..')
def file_ref(group, path)
  group.files.find { |ref| ref.path == path } || group.new_reference(path)
end
intents = file_ref(group, 'targets/workout-activity/WorkoutActivityIntents.swift')
widget = file_ref(group, 'targets/workout-activity/WorkoutActivityWidget.swift')
attributes = file_ref(group, 'modules/rest-timer/ios/Shared/WorkoutActivityAttributes.swift')
file_ref(group, 'targets/workout-activity/Info.plist')

# 2. The app runs the Lock Screen buttons.
app.add_file_references([intents]) unless app.source_build_phase.files_references.include?(intents)

# 3. One setting names both bundles.
project.build_configurations.each { |config| config.build_settings['GROWTH_APP_ID'] ||= DEFAULT_APP_ID }
app.build_configurations.each { |config| config.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = '$(GROWTH_APP_ID)' }

# 4. The widget extension.
ext = project.targets.find { |target| target.name == EXT_TARGET }
unless ext
  ext = project.new_target(:app_extension, EXT_TARGET, :ios, '17.0', nil, :swift)
  puts "Added the #{EXT_TARGET} extension"
end
[widget, intents, attributes].each do |ref|
  ext.add_file_references([ref]) unless ext.source_build_phase.files_references.include?(ref)
end
ext.build_configurations.each do |config|
  settings = config.build_settings
  settings['PRODUCT_NAME'] = '$(TARGET_NAME)'
  settings['PRODUCT_BUNDLE_IDENTIFIER'] = '$(GROWTH_APP_ID).WorkoutActivity'
  settings['INFOPLIST_FILE'] = '../targets/workout-activity/Info.plist'
  settings['GENERATE_INFOPLIST_FILE'] = 'NO'
  settings['IPHONEOS_DEPLOYMENT_TARGET'] = '17.0'
  settings['SWIFT_VERSION'] = '5.0'
  settings['TARGETED_DEVICE_FAMILY'] = '1,2'
  settings['SKIP_INSTALL'] = 'YES'
  settings['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  settings['CODE_SIGN_STYLE'] = 'Automatic'
  settings['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  settings['MARKETING_VERSION'] = '0.1.0'
  settings['CURRENT_PROJECT_VERSION'] = '1'
  settings['SWIFT_EMIT_LOC_STRINGS'] = 'YES'
  app_team = app.build_configurations.find { |c| c.name == config.name }&.build_settings&.dig('DEVELOPMENT_TEAM')
  settings['DEVELOPMENT_TEAM'] = app_team if app_team
end

# 5. The app builds and embeds the extension.
app.add_dependency(ext) unless app.dependencies.any? { |dep| dep.target == ext }
embed = app.copy_files_build_phases.find { |phase| phase.name == 'Embed Foundation Extensions' }
unless embed
  embed = app.new_copy_files_build_phase('Embed Foundation Extensions')
  embed.symbol_dst_subfolder_spec = :plug_ins
end
unless embed.files_references.include?(ext.product_reference)
  build_file = embed.add_file_reference(ext.product_reference)
  build_file.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
end

project.save
puts 'Workout Live Activity wired into ios/GROWTH.xcodeproj. Now: (cd ios && LANG=en_US.UTF-8 pod install)'
